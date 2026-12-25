import { eq, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import * as decide from "@/agent/approvals/decide";
import { syncTelegram } from "@/agent/runtime/telegram";
import { POST } from "@/app/api/webhooks/telegram/route";
import { auditLog, orders, tenants } from "@/db/schema";
import { resetDemoStore } from "@/domain/demo/sandbox";
import { createLinkCode, readLinkedAccount, unlinkAccount } from "@/domain/telegram/link";
import * as logger from "@/lib/logger";
import { addMinutes } from "@/lib/time";
import { freshStore } from "./agent-helpers";
import { owner } from "./helpers";
import { askForDiscount, askOwner, fakeTelegram, linkAccount, newAccount, refuse, setTelegram, TELEGRAM } from "./telegram-tiruan";

// after() hanya ada di dalam server Next.js, jadi pekerjaannya dikumpulkan, lalu dijalankan tesnya sendiri.
const scheduled = vi.hoisted((): (() => Promise<unknown>)[] => []);
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (run: () => Promise<unknown>) => scheduled.push(run) }));
vi.mock("@/agent/approvals/decide", { spy: true });

const store = freshStore();
const { storeId, inStore, say, readApprovals, readRun } = store;
let telegram: ReturnType<typeof fakeTelegram>;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  scheduled.length = 0;
  telegram = fakeTelegram();
  logged = vi.spyOn(logger, "logError").mockImplementation(() => {});
  return () => vi.unstubAllGlobals();
});

type Account = ReturnType<typeof newAccount>;
const post = (body: string, secret: string | null = TELEGRAM.TELEGRAM_WEBHOOK_SECRET) =>
  POST(new NextRequest("https://restu.example.com/api/webhooks/telegram", { method: "POST", headers: secret === null ? {} : { "x-telegram-bot-api-secret-token": secret }, body }));

// Satu kabar sampai ke rutenya, lalu pekerjaan sesudah jawabannya diselesaikan.
async function receive(update: object) {
  expect((await post(JSON.stringify({ update_id: 7, ...update }))).status).toBe(200);
  await Promise.all(scheduled.splice(0).map((run) => run()));
}

const write = (text: string, { chatId, userId, name }: Account, type = "private") =>
  receive({ message: { message_id: 1, date: 1, from: { id: userId, is_bot: false, first_name: name }, chat: { id: chatId, type }, text } });
const said = (account: Account) => telegram.messages.filter(({ chatId }) => chatId === account.chatId).map(({ text }) => text);

describe("yang tidak dari Telegram", () => {
  it.each([["tanpa rahasia", null], ["rahasia kosong", ""], ["rahasia yang salah", `${TELEGRAM.TELEGRAM_WEBHOOK_SECRET}x`]])("%s ditolak tanpa mengerjakan apa pun", async (_case, secret) => {
    expect((await post(JSON.stringify({ update_id: 7, message: {} }), secret)).status).toBe(401);
    expect(scheduled).toEqual([]);
  });

  it("alamatnya tidak ada selama fiturnya mati, juga dengan rahasia yang benar", async () => {
    setTelegram({ FEATURE_TELEGRAM: false });
    expect((await post("{}")).status).toBe(404);
  });

  // Telegram mengulang kabar yang tidak dijawab berhasil, jadi yang tidak dipakai pun dijawab 200.
  it.each([["bukan JSON", "<html>"], ["jenis lain", JSON.stringify({ update_id: 7, poll: {} })], ["terlalu besar", JSON.stringify({ update_id: 7, x: "a".repeat(1_000_000) })]])("kabar %s dilewati", async (_case, body) => {
    expect((await post(body)).status).toBe(200);
    expect(scheduled).toEqual([]);
  });
});

describe("menautkan lewat /start", () => {
  it("kode dari Pengaturan menautkan akunnya, dan kartu yang sedang menunggu langsung dikirim", async () => {
    await askOwner(store);
    const rina = newAccount();
    await write(`/start ${(await createLinkCode(storeId())).code}`, rina);
    expect(await inStore(readLinkedAccount)).toMatchObject(rina);
    const [{ name = "" } = {}] = await inStore((tx) => tx.select({ name: tenants.name }).from(tenants));
    expect(said(rina)).toEqual([expect.stringContaining(`menerima Kartu Restu dari ${name}`), expect.stringContaining("Boleh dibungkus kado?")]);
  });

  it("tetap tertaut walau balasannya gagal terkirim", async () => {
    const { code } = await createLinkCode(storeId());
    telegram.onCall(() => refuse(400));
    await write(`/start ${code}`, newAccount());
    expect(await inStore(readLinkedAccount)).not.toBeNull();
    expect(logged).toHaveBeenCalledOnce();
  });

  it.each([
    ["kode karangan", "/start kode-karangan", "Tautan ini tidak berlaku lagi"],
    ["tanpa kode", "/start", "hanya mengirim Kartu Restu"],
    ["pesan biasa", "Halo, ada orang?", "hanya mengirim Kartu Restu"],
  ])("%s dibalas dengan jalan ke Pengaturan", async (_case, text, reply) => {
    const stranger = newAccount();
    await write(text, stranger);
    expect(telegram.messages).toEqual([
      { chatId: stranger.chatId, messageId: 1, text: expect.stringContaining(reply), buttons: [{ text: "Buka Pengaturan", url: "http://localhost:3000/pengaturan" }] },
    ]);
  });

  it("kode yang ditulis di grup tidak menautkan apa pun, dan tidak dibalas", async () => {
    await write(`/start ${(await createLinkCode(storeId())).code}`, newAccount(), "group");
    expect(await inStore(readLinkedAccount)).toBeNull();
    expect(telegram.calls).toEqual([]);
  });

  it("orang yang terus menulis berhenti dibalas", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); // Supaya hitungannya tidak mulai lagi di tengah tes.
    onTestFinished(() => void vi.useRealTimers());
    const stranger = newAccount();
    for (let count = 0; count < 32; count++) await write("Halo", stranger);
    expect(telegram.messages).toHaveLength(30);
  });
});

describe("memutuskan lewat tombol", () => {
  let rina: Account;
  beforeEach(async () => void (rina = await linkAccount(storeId())));

  type Press = { label?: string; by?: Account; data?: string; card?: number };
  const pressed = ({ label = "Setujui", by = rina, data, card = 0 }: Press = {}) => {
    const message = telegram.messages[card];
    const button = message?.buttons.find(({ text }) => text === label);
    return {
      callback_query: {
        id: `tekan-${label}`,
        from: { id: by.userId, is_bot: false, first_name: by.name },
        message: { message_id: message?.messageId, date: 1, chat: { id: message?.chatId, type: "private" } },
        data: data ?? button?.callback_data,
      },
    };
  };
  const press = (options?: Press) => receive(pressed(options));
  const answers = () => telegram.called("answerCallbackQuery").map(({ body }) => ({ text: body.text, isAlert: body.show_alert }));
  const askForApproval = async () => {
    const run = await askForDiscount(store);
    await syncTelegram(storeId());
    return run;
  };
  const readAudit = () => inStore((tx) => tx.select({ summary: auditLog.summary, actorType: auditLog.actorType }).from(auditLog).where(like(auditLog.action, "approval.%")).orderBy(auditLog.createdAt));

  it("Setujui: agennya melanjutkan, pesannya berubah, dan auditnya menyebut Telegram", async () => {
    const run = await askForApproval();
    await press();
    expect(await readApprovals()).toMatchObject([{ status: "approved", decidedVia: "telegram", finalArgs: null }]);
    expect((await readRun(run)).status).toBe("completed");
    expect((await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1016"))))[0]).toMatchObject({ discountPct: 20, totalIdr: 340_000 });
    expect(answers()).toEqual([{ text: "Direstui. Restu melanjutkan.", isAlert: false }]);
    expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Direstui lewat Telegram"), buttons: [] }]);
    expect((await readAudit()).at(-1)).toEqual({ actorType: "owner", summary: "Disetujui pemilik lewat Telegram: Beri diskon 20% untuk pesanan KTH-1016" });
  });

  it("Tolak: aksinya tidak dikerjakan", async () => {
    await askForApproval();
    await press({ label: "Tolak" });
    expect(await readApprovals()).toMatchObject([{ status: "rejected", decidedVia: "telegram" }]);
    expect((await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1016"))))[0]).toMatchObject({ discountPct: 0 });
    expect(answers()).toEqual([{ text: "Ditolak. Restu melanjutkan tanpa aksi ini.", isAlert: false }]);
    expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Ditolak lewat Telegram"), buttons: [] }]);
  });

  it("kabar yang datang dua kali, atau dua tombol yang ditekan bersamaan, hanya satu yang jadi keputusan", async () => {
    await askForApproval();
    const [approve, reject] = [pressed(), pressed({ label: "Tolak" })];
    await Promise.all([receive(approve), receive(approve), receive(reject)]);
    await receive(approve);
    expect((await readAudit()).map(({ summary }) => summary)).toHaveLength(2); // Diminta, lalu satu keputusan.
    expect(answers()).toHaveLength(4);
    expect(answers().filter(({ text }) => text === "Kartu ini sudah diputuskan atau dibatalkan.")).toHaveLength(3);
  });

  const refusals: [string, () => Promise<unknown>, string][] = [
    ["akun lain", () => press({ by: newAccount("Bayu") }), "hanya bisa diputuskan akun yang tertaut"],
    ["tanda tangan karangan", () => press({ data: `approve:${"A".repeat(43)}` }), "Kartunya berubah sejak tombol ini dikirim"],
    ["tombol Tolak yang diubah menjadi Setujui", () => press({ data: buttonData("Tolak").replace("reject", "approve") }), "Kartunya berubah sejak tombol ini dikirim"],
    ["tanpa isi", () => press({ data: "" }), "Kartunya berubah sejak tombol ini dikirim"],
    ["pesan yang tidak dikenal", () => receive({ callback_query: { id: "q", from: { id: rina.userId, first_name: "Rina" }, inline_message_id: "x", data: buttonData("Setujui") } }), "Kartu ini tidak berlaku lagi"],
  ];
  const buttonData = (label: string) => telegram.messages[0]?.buttons.find(({ text }) => text === label)?.callback_data ?? "";
  it.each(refusals)("ditolak: %s", async (_case, attempt, reason) => {
    await askForApproval();
    await attempt();
    expect(await readApprovals()).toMatchObject([{ status: "pending" }]);
    expect(answers()).toEqual([{ text: expect.stringContaining(reason), isAlert: true }]);
    expect(logged).not.toHaveBeenCalled();
  });

  it("tombol milik kartu lain tidak berlaku, walau di chat yang sama", async () => {
    await askForApproval();
    await askOwner(store);
    await syncTelegram(storeId());
    await press({ card: 1, data: buttonData("Setujui") });
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["pending", "pending"]);
  });

  it("pelanggan yang baru menulis lagi harus dibaca dulu: kartunya diperbarui, lalu tombol barunya berlaku", async () => {
    await askForApproval();
    const old = pressed();
    await say("Eh, tidak jadi", "Dimas Aryo");
    await press();
    expect(await readApprovals()).toMatchObject([{ status: "pending" }]);
    expect(telegram.messages[0]?.text).toContain("“Eh, tidak jadi”");
    await receive(old); // Dari tampilan sebelum pesannya tertulis.
    expect(await readApprovals()).toMatchObject([{ status: "pending" }]);
    await press();
    expect(await readApprovals()).toMatchObject([{ status: "approved" }]);
    expect(answers().map(({ text }) => text)).toEqual([
      "Pelanggan baru saja menulis lagi. Baca dulu pesannya, lalu putuskan.",
      "Kartunya berubah sejak tombol ini dikirim. Baca lagi isinya, lalu putuskan.",
      "Direstui. Restu melanjutkan.",
    ]);
  });

  it("yang sudah diputuskan di web tidak bisa diputuskan lagi, dan pesannya ikut diperbarui", async () => {
    await askForApproval();
    await store.decide({ kind: "reject" });
    await press();
    expect(await readApprovals()).toMatchObject([{ status: "rejected", decidedVia: "web" }]);
    expect(answers()).toEqual([{ text: "Kartu ini sudah diputuskan atau dibatalkan.", isAlert: true }]);
    expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Ditolak lewat web"), buttons: [] }]);
  });

  it("yang waktunya habis tidak dikerjakan walau tombolnya ditekan", async () => {
    await askForApproval();
    await owner`update approvals set expires_at = ${addMinutes(new Date(), -1).toISOString()} where tenant_id = ${storeId()}`;
    await press();
    expect(await readApprovals()).toMatchObject([{ status: "expired", decidedVia: null }]);
    expect(answers()).toEqual([{ text: "Waktunya sudah habis, jadi tidak ada yang dikerjakan.", isAlert: true }]);
    expect(telegram.messages[0]).toMatchObject({ text: expect.stringContaining("Waktunya habis sebelum diputuskan"), buttons: [] });
  });

  it.each<[string, () => Promise<unknown>]>([
    ["dilepas", () => unlinkAccount(storeId())],
    ["ditautkan ke akun lain", () => linkAccount(storeId(), newAccount("Bayu"))],
    ["dikembalikan ke awal", () => resetDemoStore(storeId())],
  ])("tombol di chat lama tidak berlaku sesudah tokonya %s", async (_case, change) => {
    await askForApproval();
    await change();
    await press();
    expect(answers()).toEqual([{ text: "Kartu ini tidak berlaku lagi. Yang masih menunggu ada di Restu.", isAlert: true }]);
    expect((await readApprovals()).filter(({ status }) => status !== "pending")).toEqual([]);
  });

  it("jawaban tombol yang gagal terkirim tidak membatalkan keputusannya", async () => {
    const run = await askForApproval();
    telegram.onCall(({ method }) => (method === "answerCallbackQuery" ? refuse(400, "Bad Request: query is too old") : undefined));
    await press();
    expect((await readRun(run)).status).toBe("completed");
    expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Direstui lewat Telegram"), buttons: [] }]);
    expect(logged.mock.calls).toEqual([["tombol Telegram tidak terjawab", { tenantId: storeId() }, expect.objectContaining({ code: "400" })]]);
  });

  it("gangguan di sisi kita diakui, dan kartunya masih bisa diputuskan", async () => {
    await askForApproval();
    vi.mocked(decide.decideApproval).mockRejectedValueOnce(new Error("basis data mati"));
    await press();
    expect(answers()).toEqual([{ text: "Belum tersimpan karena ada gangguan. Coba sekali lagi.", isAlert: true }]);
    expect(logged).toHaveBeenCalledOnce();
    await press();
    expect(await readApprovals()).toMatchObject([{ status: "approved" }]);
  });
});
