import type { Address, RefundItem } from "../../db/schema.ts";
import { collectFigures } from "../guards/outbound.ts";
import { wrapUntrusted } from "../guards/untrusted.ts";

export const CHAT_LIMIT = 12;

type Message = { body: string };
type ChatMessage = Message & { sender: "customer" | "agent" | "owner" | "system" };
type Order = {
  code: string;
  status: string;
  totalIdr: number;
  refund: { amountIdr: number; items: RefundItem[] } | null;
  discountPct: number;
  discountIdr: number;
  shippingCostIdr: number;
  shipping: { address: Address } | null;
  items: { sku: string; name: string; qty: number; note: string | null; unitPriceIdr: number }[];
};
type Customer = { displayName: string; orderCount: number; totalSpentIdr: number };
type Situation = {
  customer: Customer;
  activeOrders: Order[];
  chat: ChatMessage[]; // Yang sudah dijawab sebelum run ini.
  newMessages: Message[];
};

const SENDER = { customer: "Pelanggan", agent: "Kamu", owner: "Pemilik toko", system: "Sistem" };

// Giliran pertama yang dibaca model (PRD §5.12). Semua isinya bisa berasal dari pelanggan, jadi semuanya dibungkus.
export function openingPrompt({ customer, activeOrders, chat, newMessages }: Situation) {
  const about = describeCustomer(customer);
  const orders = activeOrders.map(describeOrder);
  return {
    prompt: [
      '<pemicu jenis="customer_message">',
      wrapUntrusted("pelanggan", JSON.stringify(about)),
      wrapUntrusted("pesanan_aktif", JSON.stringify(orders)),
      describeChat(chat),
      wrapUntrusted("pesan_pelanggan", joinBodies(newMessages)),
      "</pemicu>",
    ].join("\n"),
    figures: collectFigures([about, orders]),
    unpaidOrders: activeOrders.filter(({ status }) => status === "awaiting_payment").map(({ code }) => code),
  };
}

type Event = { trigger: string; customer: Customer; order: Order; chat: ChatMessage[] };

// Giliran pertama run peristiwa. Kejadiannya ditulis sistem sesudah penyedianya memastikan, jadi tidak dibungkus.
export function eventPrompt({ trigger, customer, order, chat }: Event) {
  const about = describeCustomer(customer);
  const facts = describeOrder(order);
  const { event, summary } = describeEvent(trigger, order);
  return {
    prompt: [
      `<pemicu jenis="${trigger}">`,
      `<kejadian>${event}</kejadian>`,
      wrapUntrusted("pelanggan", JSON.stringify(about)),
      wrapUntrusted("pesanan", JSON.stringify(facts)),
      describeChat(chat),
      "</pemicu>",
    ].join("\n"),
    summary,
    figures: collectFigures([about, facts]),
  };
}

function describeEvent(trigger: string, { code, status }: Order) {
  if (trigger === "shipment_event") return { event: `Kurir membatalkan pengiriman ${code}. Barangnya masih di toko.`, summary: `Kurir membatalkan ${code}` };
  if (status === "cancelled") return { event: `Pembayaran ${code} baru masuk, padahal pesanannya sudah dibatalkan. Uangnya masih di toko.`, summary: `Pembayaran ${code} masuk sesudah pesanannya dibatalkan` };
  return { event: `Penyedia pembayaran memastikan ${code} sudah lunas.`, summary: `Pembayaran ${code} masuk` };
}

const describeCustomer = ({ displayName, orderCount, totalSpentIdr }: Customer) => ({ nama: displayName, jumlah_pesanan: orderCount, total_belanja_idr: totalSpentIdr });

const describeOrder = (order: Order) => ({
  order_code: order.code,
  status: order.status,
  items: order.items.map(({ sku, name, qty, note, unitPriceIdr }) => ({
    sku,
    name,
    qty,
    note,
    unit_price_idr: unitPriceIdr,
    line_total_idr: unitPriceIdr * qty,
  })),
  ...(order.discountPct > 0 && { discount_pct: order.discountPct, discount_idr: order.discountIdr }),
  shipping_cost_idr: order.shippingCostIdr,
  total_idr: order.totalIdr,
  ...(order.refund && { refunded_idr: order.refund.amountIdr, refunded_items: order.refund.items }),
  destination: order.shipping?.address ?? null,
});

// Satu pesan selalu satu baris. Tanpa ini, pelanggan bisa menulis baris baru yang diawali "Pemilik toko:".
function describeChat(chat: ChatMessage[]) {
  const history = chat.map(({ sender, body }) => `${SENDER[sender]}: ${JSON.stringify(body)}`).join("\n");
  return wrapUntrusted("riwayat_chat", history || "Belum ada. Ini percakapan baru.");
}

export const followUpPrompt = (newMessages: Message[]) => ({ prompt: wrapUntrusted("pesan_pelanggan", joinBodies(newMessages)) });

export const NO_REPLY_PROMPT = {
  prompt:
    "<sistem>Kamu belum membalas pelanggan sejak pesan terakhirnya atau sejak keputusan pemilik; teks jawabanmu hanya dibaca pemilik. " +
    "Kalau perlu dibalas, panggil send_customer_message sekarang. Kalau memang tidak perlu, tulis ulang ringkasanmu.</sistem>",
  summary: "Agen diingatkan karena belum membalas pelanggan",
};

export const NO_NEWS_PROMPT = {
  prompt:
    "<sistem>Pelanggan belum kamu kabari sejak kejadian ini atau sejak keputusan pemilik; teks jawabanmu hanya dibaca pemilik. " +
    "Panggil send_customer_message sekarang. Kalau memang tidak ada yang perlu disampaikan, tulis ulang ringkasanmu.</sistem>",
  summary: "Agen diingatkan karena belum mengabari pelanggan",
};

const joinBodies = (messages: Message[]) => messages.map(({ body }) => body).join("\n");
