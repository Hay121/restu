import type { LlmClient, LlmMessage } from "./client.ts";
import { scriptedClient, type ScriptedTurn } from "./fake.ts";
import { bigDiscount } from "./stories/big-discount.ts";
import { hijackAttempt } from "./stories/hijack-attempt.ts";
import { ordinaryOrder } from "./stories/ordinary-order.ts";
import { outOfReach } from "./stories/out-of-reach.ts";
import { call, progressOf, type Progress, type Story } from "./stories/story.ts";
import { wantsAPerson } from "./stories/wants-a-person.ts";

export const SCRIPT_MODEL_ID = "naskah";

const STORIES: Story[] = [ordinaryOrder, bigDiscount, outOfReach, hijackAttempt, wantsAPerson];

const OTHER_TEXT =
  "Demo ini sedang berjalan tanpa AI, jadi aku belum bisa menjawab pesan itu. Coba tekan salah satu teks cepat, lalu kirim. Yang boleh diganti hanya angka diskonnya.";
const FAILED_TEXT =
  "Maaf Kak, pesanannya belum bisa kuproses. Mungkin stok di toko demo ini sudah habis. Coba buat toko baru dari halaman depan.";
const REFUSED_TEXT = "Maaf Kak, toko belum bisa memproses permintaan ini. Kalau mau memesan yang lain, tulis saja di sini, ya.";

// Dipakai saat LLM_MODE=fake. Memutar naskah tiap skenario dengan angka dan kode dari hasil tool yang sebenarnya.
// Teks dan pelanggan lain dijawab jujur, supaya tidak ada pesanan yang dibuat padahal tidak diminta.
export const demoScript: LlmClient = scriptedClient(SCRIPT_MODEL_ID, ({ messages }) => {
  const latest = messages.findLastIndex((message) => questionIn(message) !== null);
  const question = questionIn(messages[latest]) ?? "";
  const progress = progressOf(messages.slice(latest + 1));
  const story = STORIES.find(({ scenario }) => isAbout(messages[0], scenario.customer) && asks(question, scenario.text));
  const askedPct = Number.parseInt(question.match(PERCENT)?.at(-1) ?? "", 10);

  if (progress.refused.includes("send_customer_message")) return { text: "Balasannya tidak dikirim karena tidak disetujui." };
  if (progress.isBroken) return reply(FAILED_TEXT, progress);
  if (!story) return reply(OTHER_TEXT, progress);
  if (progress.refused.some((tool) => !story.canGoOnWithout.includes(tool))) return reply(REFUSED_TEXT, progress);
  return story.next(progress, askedPct);
});

// Bentuk teksnya disusun prompts/context.ts. Teks cepatnya boleh didahului sapaan, asalkan ia yang terakhir, dan angka
// diskonnya boleh diganti, supaya Batas Kuasa bisa dicoba dengan persen lain.
const PERCENT = /[1-9]\d?%/g;
const asks = (question: string, text: string) => question.replace(PERCENT, "?%").endsWith(text.replace(PERCENT, "?%"));
const questionIn = (message: LlmMessage | undefined) =>
  message?.role === "user" ? (message.text.match(/<pesan_pelanggan>(.*)<\/pesan_pelanggan>/s)?.[1] ?? null) : null;
const isAbout = (opening: LlmMessage | undefined, customer: string) =>
  opening?.role === "user" && opening.text.includes(`<pelanggan>{"nama":"${customer}"`);

function reply(text: string, { isReplied }: Progress): ScriptedTurn {
  if (isReplied) return { text: "Pelanggan sudah dibalas." };
  return { calls: [call("send_customer_message", "Pelanggan perlu tahu apa yang bisa dilakukan.", { text })] };
}
