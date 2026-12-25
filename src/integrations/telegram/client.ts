import { z } from "zod";
import { env } from "../../lib/env.ts";
import { callService, type Effect, type Service } from "../http.ts";

// Telegram Bot API (https://core.telegram.org/bots/api), dipanggil langsung tanpa pustaka (docs/adr/0010-restu-lewat-telegram.md).
const telegram: Service = {
  name: "telegram",
  baseUrl: "https://api.telegram.org",
  readKey: () => env().TELEGRAM_BOT_TOKEN,
  meanings: { "403": "rejected" }, // Botnya diblokir pemilik akunnya. Mengulang tidak menolong.
};

export type Button = { text: string } & ({ data: string } | { url: string });
export type Buttons = Button[][]; // Menurut baris.
type Message = { chatId: number; text: string; buttons?: Buttons };

// Batas Telegram 4.096 huruf. Disisakan sedikit, karena cara Telegram menghitung hurufnya tidak dijelaskan.
export const MAX_MESSAGE_LENGTH = 4_000;
const MAX_ANSWER_LENGTH = 200;

// Hasilnya nomor pesannya di chat itu. Tidak pernah diulang: jawaban yang hilang bisa berarti pesannya sudah sampai.
export async function sendMessage(message: Message): Promise<number> {
  const answer = z.object({ message_id: z.int() });
  return (await call("sendMessage", "once", contentOf(message), answer)).message_id;
}

export const editMessage = ({ messageId, ...message }: Message & { messageId: number }) =>
  call("editMessageText", "repeatable", { ...contentOf(message), message_id: messageId }, z.unknown());

// Wajib untuk setiap tombol yang ditekan. Tanpa ini tombolnya tampak terus memuat.
export const answerPress = ({ pressId, text, isAlert = false }: { pressId: string; text: string; isAlert?: boolean }) =>
  call("answerCallbackQuery", "repeatable", { callback_query_id: pressId, text: cut(text, MAX_ANSWER_LENGTH), show_alert: isAlert }, z.unknown());

export const readBot = () => call("getMe", "read", undefined, z.object({ username: z.string() }));

export const registerWebhook = (url: string) =>
  call("setWebhook", "repeatable", { url, secret_token: env().TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] }, z.unknown());

export async function readWebhook() {
  const answer = z.object({ url: z.string(), pending_update_count: z.int(), last_error_date: z.int().optional(), last_error_message: z.string().optional() });
  const { url, pending_update_count: waiting, last_error_date: date, last_error_message: text } = await call("getWebhookInfo", "read", undefined, answer);
  return { url, waiting, lastProblem: date === undefined ? null : { at: new Date(date * 1_000), text: text ?? "" } };
}

// Teks biasa tanpa parse_mode, jadi tulisan pelanggan tidak perlu di-escape dan tidak bisa mengubah bentuk pesannya.
// Papan tombolnya selalu dikirim: yang kosong menghapus tombol lama.
const contentOf = ({ chatId, text, buttons = [] }: Message) => ({
  chat_id: chatId,
  text,
  link_preview_options: { is_disabled: true },
  reply_markup: { inline_keyboard: buttons.map((row) => row.map((button) => ("url" in button ? button : { text: button.text, callback_data: button.data }))) },
});

// Memotong tanpa meninggalkan separuh emoji.
export const cut = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "")}…`);

async function call<Result>(method: string, effect: Effect, body: Record<string, unknown> | undefined, result: z.ZodType<Result>): Promise<Result> {
  const path = `/bot${env().TELEGRAM_BOT_TOKEN}/${method}`;
  return (await callService(telegram, { method: "POST", path, effect, body, answer: z.object({ result }) })).result;
}
