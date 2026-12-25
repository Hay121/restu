import { z } from "zod";
import { parseJson } from "../http.ts";

// Satu kabar dari Telegram, hanya bagian yang dipakai Restu: pesan di chat pribadi, dan tombol yang ditekan.
export type Press = { kind: "press"; pressId: string; userId: number; message: { chatId: number; messageId: number } | null; data: string };
export type Note = { kind: "message"; chatId: number; userId: number; name: string; text: string };

const from = z.object({ id: z.int(), first_name: z.string(), last_name: z.string().optional() });
const chat = z.object({ id: z.int(), type: z.string() });
const update = z.object({
  message: z.object({ from, chat, text: z.string().default("") }).optional(),
  callback_query: z.object({ id: z.string(), from, message: z.object({ message_id: z.int(), chat }).optional(), data: z.string().default("") }).optional(),
});

// null: kabar yang tidak dipakai, misalnya pesan di grup.
export function readUpdate(body: string): Press | Note | null {
  const { message, callback_query: press } = update.safeParse(parseJson(body)).data ?? {};
  if (press) {
    const place = press.message && { chatId: press.message.chat.id, messageId: press.message.message_id };
    return { kind: "press", pressId: press.id, userId: press.from.id, message: place ?? null, data: press.data };
  }
  if (message?.chat.type !== "private") return null;
  const name = [message.from.first_name, message.from.last_name].filter(Boolean).join(" ");
  return { kind: "message", chatId: message.chat.id, userId: message.from.id, name, text: message.text };
}
