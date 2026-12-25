import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { POST } from "@/app/api/webhooks/telegram/route";
import { tenants } from "@/db/schema";
import { createLinkCode, readLinkedAccount } from "@/domain/telegram/link";
import * as logger from "@/lib/logger";
import { freshStore } from "./agent-helpers";
import { askOwner, fakeTelegram, newAccount, refuse, setTelegram, TELEGRAM } from "./telegram-tiruan";

// after() hanya ada di dalam server Next.js, jadi pekerjaannya dikumpulkan, lalu dijalankan tesnya sendiri.
const scheduled = vi.hoisted((): (() => Promise<unknown>)[] => []);
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (run: () => Promise<unknown>) => scheduled.push(run) }));

const store = freshStore();
const { storeId, inStore } = store;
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
