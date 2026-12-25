import { vi } from "vitest";
import { createLinkCode, redeemLinkCode } from "@/domain/telegram/link";
import * as config from "@/lib/env";
import { call, script, work, type freshStore } from "./agent-helpers";

const settings = config.env();
export const TELEGRAM = {
  FEATURE_TELEGRAM: true,
  TELEGRAM_BOT_TOKEN: "110201543:token-khusus-tes",
  TELEGRAM_WEBHOOK_SECRET: "rahasia-webhook-khusus-tes-telegram",
  TELEGRAM_BOT_USERNAME: "restu_uji_bot",
};
export const setTelegram = (change: Partial<config.Env> = {}) => vi.spyOn(config, "env").mockReturnValue({ ...settings, ...TELEGRAM, ...change });

type Button = { text: string; url?: string; callback_data?: string };
type Call = { method: string; body: { chat_id?: number; message_id?: number; text?: string; show_alert?: boolean; reply_markup?: { inline_keyboard: Button[][] } } };
type Interruption = (call: Call) => Promise<Response | void> | Response | void;

const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status });
export const refuse = (code: number, description = "") => answer(code, { ok: false, error_code: code, description });

// Telegram palsu. Pesannya disimpan seperti yang terlihat pemilik di chatnya, jadi yang diperiksa tes akibatnya, bukan
// hanya permintaannya. Kedua penolakan penyuntingannya meniru Telegram yang asli.
export function fakeTelegram() {
  setTelegram();
  const calls: Call[] = [];
  const messages: { chatId: number; messageId: number; text: string; buttons: Button[] }[] = [];
  let interrupt: Interruption = () => {};

  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const prefix = `https://api.telegram.org/bot${TELEGRAM.TELEGRAM_BOT_TOKEN}/`;
    if (!url.startsWith(prefix)) throw new Error("Tes ini memanggil alamat yang bukan Telegram.");
    const sent: Call = { method: url.slice(prefix.length), body: JSON.parse(String(init.body)) };
    calls.push(sent);
    return (await interrupt(sent)) ?? handle(sent);
  });

  function handle({ method, body }: Call) {
    const { chat_id: chatId = 0, message_id: messageId = calls.length, text = "" } = body;
    const buttons = (body.reply_markup?.inline_keyboard ?? []).flat();
    if (method === "sendMessage") messages.push({ chatId, messageId, text, buttons });
    if (method === "editMessageText") {
      const message = messages.find((shown) => shown.chatId === chatId && shown.messageId === messageId);
      if (!message) return refuse(400, "Bad Request: message to edit not found");
      if (message.text === text && JSON.stringify(message.buttons) === JSON.stringify(buttons)) return refuse(400, "Bad Request: message is not modified");
      Object.assign(message, { text, buttons });
    }
    return answer(200, { ok: true, result: method === "sendMessage" ? { message_id: messageId } : true });
  }

  return {
    calls,
    messages,
    called: (method: string) => calls.filter((sent) => sent.method === method),
    // Dijalankan tepat saat Telegram menerima permintaannya. Hasilnya, bila ada, menjadi jawaban Telegram.
    onCall: (run: Interruption) => void (interrupt = run),
  };
}

// Id acak, jadi tes yang berjalan bersamaan tidak berebut akun. Lebih besar dari 32 bit, seperti akun baru sekarang.
export function newAccount(name = "Rina Safitri") {
  const id = 5_000_000_000 + Math.floor(Math.random() * 1_000_000_000);
  return { chatId: id, userId: id, name };
}

export async function linkAccount(tenantId: string, account = newAccount()) {
  await redeemLinkCode((await createLinkCode(tenantId)).code, account);
  return account;
}

type TestStore = ReturnType<typeof freshStore>;

// Dimas minta diskon di atas batas otomatis, jadi agen meminta restu. Judul kartunya "Beri diskon 20% untuk pesanan KTH-1016".
export async function askForDiscount({ startRun }: Pick<TestStore, "startRun">) {
  const run = await startRun("Halimun 5 ya, diskon dong", "Dimas Aryo");
  const draft = call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 5 }] });
  await work(run, script({ calls: [draft] }, { calls: [call("apply_discount", { order_code: "KTH-1016", percent: 20 })] }));
  return run;
}

export async function askOwner({ startRun }: Pick<TestStore, "startRun">, question = "Boleh dibungkus kado?") {
  const run = await startRun("Bisa jadi kado?");
  await work(run, script({ calls: [call("ask_owner", { question })] }));
  return run;
}
