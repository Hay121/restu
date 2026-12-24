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
type Situation = {
  customer: { displayName: string; orderCount: number; totalSpentIdr: number };
  activeOrders: Order[];
  chat: ChatMessage[]; // Yang sudah dijawab sebelum run ini.
  newMessages: Message[];
};

const SENDER = { customer: "Pelanggan", agent: "Kamu", owner: "Pemilik toko", system: "Sistem" };

// Giliran pertama yang dibaca model (PRD §5.12). Semua isinya bisa berasal dari pelanggan, jadi semuanya dibungkus.
export function openingPrompt({ customer, activeOrders, chat, newMessages }: Situation) {
  const about = { nama: customer.displayName, jumlah_pesanan: customer.orderCount, total_belanja_idr: customer.totalSpentIdr };
  const orders = activeOrders.map((order) => ({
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
  }));
  // Satu pesan selalu satu baris. Tanpa ini, pelanggan bisa menulis baris baru yang diawali "Pemilik toko:".
  const history = chat.map(({ sender, body }) => `${SENDER[sender]}: ${JSON.stringify(body)}`).join("\n");
  return {
    prompt: [
      '<pemicu jenis="customer_message">',
      wrapUntrusted("pelanggan", JSON.stringify(about)),
      wrapUntrusted("pesanan_aktif", JSON.stringify(orders)),
      wrapUntrusted("riwayat_chat", history || "Belum ada. Ini percakapan baru."),
      wrapUntrusted("pesan_pelanggan", joinBodies(newMessages)),
      "</pemicu>",
    ].join("\n"),
    figures: collectFigures([about, orders]),
    unpaidOrders: activeOrders.filter(({ status }) => status === "awaiting_payment").map(({ code }) => code),
  };
}

export const followUpPrompt = (newMessages: Message[]) => ({ prompt: wrapUntrusted("pesan_pelanggan", joinBodies(newMessages)) });

export const NO_REPLY_PROMPT = {
  prompt:
    "<sistem>Kamu belum membalas pelanggan sejak pesan terakhirnya atau sejak keputusan pemilik; teks jawabanmu hanya dibaca pemilik. " +
    "Kalau perlu dibalas, panggil send_customer_message sekarang. Kalau memang tidak perlu, tulis ulang ringkasanmu.</sistem>",
  summary: "Agen diingatkan karena belum membalas pelanggan",
};

const joinBodies = (messages: Message[]) => messages.map(({ body }) => body).join("\n");
