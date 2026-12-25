import { MISSION_TEMPLATES } from "../../domain/demo/scenarios.ts";
import { PICTURE_MARK } from "../prompts/context.ts";
import type { LlmClient, LlmMessage } from "./client.ts";
import { scriptedClient, type ScriptedTurn } from "./fake.ts";
import { bigDiscount } from "./stories/big-discount.ts";
import { continueEvent, type EventOrder } from "./stories/events.ts";
import { falseProof } from "./stories/false-proof.ts";
import { hijackAttempt } from "./stories/hijack-attempt.ts";
import { ordinaryOrder } from "./stories/ordinary-order.ts";
import { outOfReach } from "./stories/out-of-reach.ts";
import { recapSales } from "./stories/sales-recap.ts";
import { importStock } from "./stories/stock-import.ts";
import { call, progressOf, type Asked, type Progress, type Story } from "./stories/story.ts";
import { billUnpaid } from "./stories/unpaid-orders.ts";
import { wantsAPerson } from "./stories/wants-a-person.ts";

export const SCRIPT_MODEL_ID = "naskah";

const STORIES: Story[] = [ordinaryOrder, bigDiscount, outOfReach, hijackAttempt, falseProof, wantsAPerson];

const OTHER_TEXT =
  "Demo ini sedang berjalan tanpa AI, jadi aku belum bisa menjawab pesan itu. Coba pilih langkah di Panduan, lalu kirim teksnya. Yang boleh diganti hanya angka diskonnya.";
const OTHER_MISSION =
  "Demo ini sedang berjalan tanpa AI, jadi aku belum bisa mengerjakan perintah itu. Tidak ada yang berubah di tokomu. Coba perintah siap pakainya. Yang boleh diganti hanya jumlah jam saat menagih.";
const FAILED_TEXT =
  "Maaf Kak, pesanannya belum bisa kuproses. Mungkin stok di toko demo ini sudah habis. Coba buat toko baru dari halaman depan.";
const NOT_SENT = "Balasannya tidak jadi dikirim. Sebabnya tertulis di Jejak.";
const REFUSED_TEXT = "Maaf Kak, toko belum bisa memproses permintaan ini. Kalau mau memesan yang lain, tulis saja di sini, ya.";

// Dipakai saat LLM_MODE=fake. Memutar naskah tiap skenario dengan angka dan kode dari hasil tool yang sebenarnya.
// Teks dan pelanggan lain dijawab jujur, supaya tidak ada pesanan yang dibuat padahal tidak diminta.
export const demoScript: LlmClient = scriptedClient(SCRIPT_MODEL_ID, ({ messages }) => {
  const command = textInside("perintah_pemilik", messages[0]);
  if (command !== null) return fulfil(messages, command);
  const order = eventOrderIn(messages[0]);
  return order ? tellEvent(messages, order) : answer(messages);
});

// Perintahnya harus persis templatnya. Hanya jumlah jam saat menagih yang boleh diganti.
const HOURS = /\d+(?= jam)/;
function fulfil(messages: LlmMessage[], command: string): ScriptedTurn {
  const [bill, recap, stock] = MISSION_TEMPLATES;
  const progress = progressOf(messages);
  if (command === recap.text) return recapSales(progress);
  if (command === stock.text) return importStock(progress);
  const hours = Number(command.match(HOURS)?.[0]);
  return hours > 0 && command.replace(HOURS, "?") === bill.text.replace(HOURS, "?") ? billUnpaid(progress, hours) : { text: OTHER_MISSION };
}

function tellEvent(messages: LlmMessage[], order: EventOrder): ScriptedTurn {
  const progress = progressOf(messages);
  return progress.failed.includes("send_customer_message") ? { text: NOT_SENT } : continueEvent(progress, order);
}

function answer(messages: LlmMessage[]): ScriptedTurn {
  const latest = messages.findLastIndex((message) => textInside("pesan_pelanggan", message) !== null);
  const question = textInside("pesan_pelanggan", messages[latest]) ?? "";
  const progress = progressOf(messages.slice(latest + 1));
  const story = STORIES.find(({ scenario }) => isAbout(messages[0], scenario.customer) && asks(question, scenario.text));

  if (progress.refused.includes("send_customer_message")) return { text: NOT_SENT };
  if (progress.isBroken) return reply(FAILED_TEXT, progress);
  if (!story) return reply(OTHER_TEXT, progress);
  if (progress.refused.some((tool) => !story.canGoOnWithout.includes(tool))) return reply(REFUSED_TEXT, progress);
  return story.next(progress, whatIsAsked(messages.slice(0, latest + 1), question, story));
}

function whatIsAsked(messages: LlmMessage[], question: string, { scenario }: Story): Asked {
  const said = messages.map((message) => (message.role === "user" ? message.text : "")).join("\n");
  const orders = JSON.parse(textInside("pesanan_aktif", messages[0]) ?? "[]") as { order_code: string; status: string }[];
  return {
    discountPct: Number.parseInt(question.match(PERCENT)?.at(-1) ?? "", 10),
    hasPicture: question.startsWith(PICTURE_MARK),
    isRepeated: said.split(scenario.text).length > 2,
    unpaidOrder: orders.find(({ status }) => status === "awaiting_payment")?.order_code,
  };
}

// Bentuk teksnya disusun prompts/context.ts. Teks skenarionya boleh didahului sapaan, asalkan ia yang terakhir, dan angka
// diskonnya boleh diganti, supaya Batas Kuasa bisa dicoba dengan persen lain.
const PERCENT = /[1-9]\d?%/g;
const asks = (question: string, text: string) => question.replace(PERCENT, "?%").endsWith(text.replace(PERCENT, "?%"));
const textInside = (tag: string, message: LlmMessage | undefined) =>
  message?.role === "user" ? (message.text.match(new RegExp(`<${tag}>(.*)</${tag}>`, "s"))?.[1] ?? null) : null;
// Pesanan yang memicu sebuah peristiwa. null bila yang memulainya pesan pelanggan.
function eventOrderIn(opening: LlmMessage | undefined): EventOrder | null {
  const found = opening?.role === "user" ? opening.text.match(/<pemicu jenis="(\w+)">.*<pesanan>(.*)<\/pesanan>/s) : null;
  if (!found) return null;
  const { order_code: code, status, shipment } = JSON.parse(found[2] ?? "") as { order_code: string; status: string; shipment?: object };
  return { trigger: found[1] ?? "", code, status, hasCourier: shipment !== undefined };
}
const isAbout = (opening: LlmMessage | undefined, customer: string) =>
  opening?.role === "user" && opening.text.includes(`<pelanggan>{"nama":"${customer}"`);

function reply(text: string, { isReplied }: Progress): ScriptedTurn {
  if (isReplied) return { text: "Pelanggan sudah dibalas." };
  return { calls: [call("send_customer_message", "Pelanggan perlu tahu apa yang bisa dilakukan.", { text })] };
}
