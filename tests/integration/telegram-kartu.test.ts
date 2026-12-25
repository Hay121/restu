import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { pauseAgent } from "@/agent/runtime/control";
import { syncTelegram } from "@/agent/runtime/telegram";
import { telegramCards } from "@/db/schema";
import { createLinkCode, listStoresBehind, redeemLinkCode, unlinkAccount } from "@/domain/telegram/link";
import * as logger from "@/lib/logger";
import { addMinutes } from "@/lib/time";
import { networkError } from "../unit/penyedia-tiruan";
import { freshStore } from "./agent-helpers";
import { owner } from "./helpers";
import { askForDiscount, askOwner, fakeTelegram, linkAccount, newAccount, refuse, setTelegram } from "./telegram-tiruan";

const store = freshStore();
const { storeId, inStore, say, readApprovals, decide } = store;
let telegram: ReturnType<typeof fakeTelegram>;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  telegram = fakeTelegram();
  logged = vi.spyOn(logger, "logError").mockImplementation(() => {});
  return () => vi.unstubAllGlobals();
});

const sync = () => syncTelegram(storeId());
const readCards = () => inStore((tx) => tx.select().from(telegramCards));
const labels = () => telegram.messages.map(({ buttons }) => buttons.map(({ text }) => text));
const texts = () => telegram.messages.map(({ text }) => text);
// Seperti dua menit kemudian.
const letTurnLapse = () => owner`update telegram_links set busy_until = now() - interval '1 second' where tenant_id = ${storeId()}`;

async function linkAndAsk() {
  const account = await linkAccount(storeId());
  await askForDiscount(store);
  await sync();
  return account;
}

describe("mengirim kartu yang menunggu", () => {
  it("sekali saja, walau disamakan berulang dan bersamaan", async () => {
    const { chatId } = await linkAccount(storeId());
    await askForDiscount(store);
    await Promise.all([sync(), sync(), sync()]);
    await sync();
    expect(telegram.calls.map(({ method }) => method)).toEqual(["sendMessage"]);
    expect(telegram.messages).toMatchObject([{ chatId, text: expect.stringContaining("Beri diskon 20% untuk pesanan KTH-1016") }]);
    expect(labels()).toEqual([["Setujui", "Tolak", "Buka di Restu"]]);
    const [approval] = await readApprovals();
    expect(await readCards()).toMatchObject([{ approvalId: approval?.id, chatId, messageId: telegram.messages[0]?.messageId, messagesSeen: 0, state: "open" }]);
  });

  it("semuanya, dari yang paling lama, juga yang sudah ada sebelum akunnya ditautkan", async () => {
    await askOwner(store);
    await askForDiscount(store);
    await linkAccount(storeId());
    await sync();
    expect(texts()).toEqual([expect.stringContaining("Boleh dibungkus kado?"), expect.stringContaining("Beri diskon 20%")]);
  });

  // Batas Kuasa hanya diubah dari web, tetapi pemilik yang memakai Telegram tetap perlu tahu ada usulannya.
  it("usulan Naik Kepercayaan sampai tanpa tombol setuju, lalu mengikuti keputusannya di web", async () => {
    await linkAccount(storeId());
    await store.propose();
    expect(await listStoresBehind(1_000)).toContain(storeId());
    await sync();
    expect(texts()).toEqual([expect.stringContaining("Naikkan batas diskon otomatis dari 10% jadi 20%")]);
    expect(labels()).toEqual([["Buka di Restu"]]);
    expect(await listStoresBehind(1_000)).not.toContain(storeId());

    await decide({ kind: "approve" });
    await sync();
    expect(texts()).toEqual([expect.stringMatching(/Direstui lewat web pukul .* WIB\.\nBatas baru berlaku/)]);
    expect(labels()).toEqual([[]]);
    expect(await readCards()).toMatchObject([{ state: "closed" }]);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["belum ada akun yang tertaut", async () => {}],
    ["kodenya sudah dibuat tetapi belum dibuka", () => createLinkCode(storeId())],
    ["akunnya sudah dilepas", async () => (await linkAccount(storeId()), unlinkAccount(storeId()))],
    ["fiturnya mati", async () => (await linkAccount(storeId()), setTelegram({ FEATURE_TELEGRAM: false }))],
    ["waktunya sudah habis", async () => (await linkAccount(storeId()), owner`update approvals set expires_at = now() where tenant_id = ${storeId()}`)],
  ])("tidak dikirim bila %s", async (_case, arrange) => {
    await askForDiscount(store);
    await arrange();
    await sync();
    expect(telegram.calls).toEqual([]);
  });
});

describe("mengikuti kartunya", () => {
  it.each<[string, () => Promise<unknown>, string]>([
    ["disetujui di web", () => decide({ kind: "approve" }), "Direstui lewat web"],
    ["diubah di web", () => decide({ kind: "approve", value: 15 }), "Kamu mengubahnya jadi 15%."],
    ["ditolak di web", () => decide({ kind: "reject" }), "Ditolak lewat web"],
    ["kedaluwarsa", () => withdrawApprovals(storeId(), addMinutes(new Date(), 999)), "Waktunya habis"],
    ["dicabut karena Restu dijeda", () => pauseAgent(storeId()), "Dibatalkan, karena Restu dihentikan"],
  ])("yang %s berubah menjadi hasilnya, tanpa tombol", async (_case, change, verdict) => {
    await linkAndAsk();
    await change();
    await sync();
    await sync();
    expect(telegram.calls.map(({ method }) => method)).toEqual(["sendMessage", "editMessageText"]);
    expect(texts()).toEqual([expect.stringContaining(verdict)]);
    expect(labels()).toEqual([[]]);
    expect(await readCards()).toMatchObject([{ state: "closed" }]);
  });

  it("pesan susulan pelanggan ikut tertulis, dan tombolnya diganti", async () => {
    await linkAndAsk();
    const [old] = telegram.messages[0]?.buttons ?? [];
    await say("Eh, tidak jadi", "Dimas Aryo");
    await sync();
    await sync();
    expect(telegram.called("editMessageText")).toHaveLength(1);
    expect(texts()).toEqual([expect.stringMatching(/Dimas Aryo menulis lagi:\n“Eh, tidak jadi”$/)]);
    expect(telegram.messages[0]?.buttons[0]).toMatchObject({ text: "Setujui" });
    expect(telegram.messages[0]?.buttons[0]?.callback_data).not.toBe(old?.callback_data);
    expect(await readCards()).toMatchObject([{ messagesSeen: 1, state: "open" }]);
  });

  // Yang datang belakangan langsung pulang, karena yang sedang bekerja akan melihat perubahannya sendiri.
  it.each([
    ["dikirim", "sendMessage", async () => {}],
    ["diperbarui", "editMessageText", () => say("Jadi berapa?", "Dimas Aryo")],
  ])("yang diputuskan selagi pesannya sedang %s tetap berakhir dengan hasilnya", async (_case, method, arrange) => {
    await linkAccount(storeId());
    await askForDiscount(store);
    if (method === "editMessageText") await sync();
    await arrange();
    telegram.onCall(async (sent) => {
      if (sent.method !== method) return;
      telegram.onCall(() => {});
      await decide({ kind: "reject" });
      const before = telegram.calls.length;
      await sync();
      expect(telegram.calls).toHaveLength(before);
    });
    await sync();
    expect(texts()).toEqual([expect.stringContaining("Ditolak lewat web")]);
    expect(labels()).toEqual([[]]);
  });
});

describe("Telegram yang bermasalah", () => {
  it("tidak melempar galat, dicoba lagi sesudah dua menit, lalu kartunya sampai", async () => {
    await linkAccount(storeId());
    await askForDiscount(store);
    telegram.onCall(() => Promise.reject(networkError("ECONNREFUSED")));
    await sync();
    await sync();
    expect(telegram.calls).toHaveLength(1);
    expect(logged.mock.calls).toEqual([["kartu belum sama dengan yang di Telegram", { tenantId: storeId() }, expect.objectContaining({ kind: "unavailable" })]]);
    expect(await readCards()).toEqual([]);

    telegram.onCall(() => {});
    await letTurnLapse();
    await sync();
    expect(telegram.messages).toHaveLength(1);
  });

  it("botnya diblokir: tidak dicoba terus, dan dikirim lagi sesudah ditautkan ulang", async () => {
    const account = await linkAccount(storeId());
    await askForDiscount(store);
    telegram.onCall(() => refuse(403, "Forbidden: bot was blocked by the user"));
    await sync();
    await sync();
    expect(telegram.calls).toHaveLength(1);
    expect(await readCards()).toMatchObject([{ state: "failed", messageId: null }]);
    await decide({ kind: "reject" }); // Yang tidak pernah sampai juga tidak disunting.
    await sync();
    expect(telegram.calls).toHaveLength(1);

    telegram.onCall(() => {});
    await askOwner(store);
    await linkAccount(storeId(), account);
    await sync();
    expect(texts()).toEqual([expect.stringContaining("Boleh dibungkus kado?")]);
  });

  // Suntingannya sampai tetapi jawabannya hilang. Percobaan berikutnya ditolak karena isinya sudah sama.
  it("suntingan yang ditolak selagi kartunya menunggu tidak meninggalkan tombol di chatnya", async () => {
    await linkAndAsk();
    await say("Jadi berapa?", "Dimas Aryo");
    telegram.onCall(() => refuse(400, "Bad Request: message is not modified"));
    await sync();
    await sync();
    expect(telegram.called("editMessageText")).toHaveLength(1);
    expect(await readCards()).toMatchObject([{ state: "open", messagesSeen: 1 }]);

    telegram.onCall(() => {});
    await decide({ kind: "reject" });
    await sync();
    expect(texts()).toEqual([expect.stringContaining("Ditolak lewat web")]);
    expect(labels()).toEqual([[]]);
  });

  it("pesan yang sudah dihapus pemilik tidak disunting terus", async () => {
    await linkAndAsk();
    telegram.messages.length = 0;
    await decide({ kind: "reject" });
    await sync();
    await sync();
    expect(telegram.called("editMessageText")).toHaveLength(1);
    expect(await readCards()).toMatchObject([{ state: "closed" }]);
    expect(logged).not.toHaveBeenCalled();
  });
});

describe("tautan yang berubah selagi kartunya sedang dikirim", () => {
  it("akun baru tetap menerima kartunya sendiri", async () => {
    await linkAccount(storeId());
    await askForDiscount(store);
    const bayu = newAccount("Bayu");
    telegram.onCall(async () => {
      telegram.onCall(() => {});
      await redeemLinkCode(await createLinkCode(storeId()), bayu);
    });
    await sync();
    expect(telegram.messages).toHaveLength(2);
    expect(await readCards()).toMatchObject([{ chatId: bayu.chatId, messageId: telegram.messages[1]?.messageId }]);
    expect(logged).not.toHaveBeenCalled();
  });

  it("akun yang dilepas tidak meninggalkan catatan", async () => {
    await linkAccount(storeId());
    await askForDiscount(store);
    telegram.onCall(() => unlinkAccount(storeId()));
    await sync();
    expect(await readCards()).toEqual([]);
    expect(logged).not.toHaveBeenCalled();
  });
});

it("penyapu menemukan toko yang belum sama, dan hanya itu", async () => {
  const isListed = async () => (await listStoresBehind(10_000)).includes(storeId());
  await askForDiscount(store);
  expect(await isListed()).toBe(false); // Belum tertaut.
  await linkAccount(storeId());
  expect(await isListed()).toBe(true);
  await sync();
  expect(await isListed()).toBe(false);
  await decide({ kind: "reject" });
  expect(await isListed()).toBe(true);
  await owner`update telegram_links set busy_until = now() + interval '1 minute' where tenant_id = ${storeId()}`;
  expect(await isListed()).toBe(false); // Sedang dikerjakan, atau baru saja gagal.
  await letTurnLapse();
  expect(await isListed()).toBe(true);
  await sync();
  expect(await isListed()).toBe(false);

  await askOwner(store);
  expect(await isListed()).toBe(true);
  await owner`update approvals set expires_at = now() where tenant_id = ${storeId()}`;
  expect(await isListed()).toBe(false); // Tidak sempat dikirim. Penyapu mencabutnya lebih dulu.
  expect(await inStore((tx) => tx.$count(telegramCards, eq(telegramCards.state, "open")))).toBe(0);
});
