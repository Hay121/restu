import type { Address, RefundItem } from "../../db/schema.ts";
import { describeRefund, type RefundStatus } from "../../domain/payments/refund.ts";
import { collectFigures } from "../guards/outbound.ts";
import { wrapUntrusted } from "../guards/untrusted.ts";

export const CHAT_LIMIT = 12;

type Message = { body: string; picture?: string | null };
type ChatMessage = Message & { sender: "customer" | "agent" | "owner" | "system" };
type Order = {
  code: string;
  status: string;
  totalIdr: number;
  refund: { amountIdr: number; items: RefundItem[]; status: RefundStatus; isManual: boolean } | null;
  discountPct: number;
  discountIdr: number;
  shippingCostIdr: number;
  shipping: { address: Address } | null;
  shipment: { courier: string; service: string; status: string; waybill: string | null; announcedAt: Date | null } | null;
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

// cancelled: kiriman yang batal, bila itulah kejadiannya. followUp: jadwal yang tiba. Tanpa keduanya, kejadiannya pembayaran,
// dan isManual berarti yang memastikannya pemilik, bukan penyedia pembayarannya.
type Event = {
  customer: Customer;
  order: Order;
  chat: ChatMessage[];
  isManual: boolean;
  cancelled: { note: string; hasLeftStore: boolean } | null;
  followUp: { note: string } | null;
};

// Giliran pertama run peristiwa. Kejadiannya ditulis sistem sesudah penyedianya memastikan, jadi tidak dibungkus.
export function eventPrompt({ customer, order, chat, isManual, cancelled, followUp }: Event) {
  const about = describeCustomer(customer);
  const facts = describeOrder(order);
  const { trigger, event, summary } = followUp ? describeFollowUp(order) : cancelled ? describeCancelled(order, cancelled) : describePayment(order, isManual);
  const isUntold = order.shipment !== null && order.shipment.announcedAt === null;
  return {
    prompt: [
      `<pemicu jenis="${trigger}">`,
      `<kejadian>${event}${isUntold ? " Kurirnya sudah dipesan, tetapi pelanggan belum dikabari." : ""}</kejadian>`,
      ...(followUp ? [wrapUntrusted("catatan_tindak_lanjut", followUp.note)] : []),
      wrapUntrusted("pelanggan", JSON.stringify(about)),
      wrapUntrusted("pesanan", JSON.stringify(facts)),
      describeChat(chat),
      "</pemicu>",
    ].join("\n"),
    summary,
    figures: collectFigures([about, facts]),
  };
}

function describeFollowUp({ code, status }: Order) {
  const awaited = status === "awaiting_payment" ? "Pesanannya masih menunggu dibayar." : "Paketnya belum tercatat sampai.";
  return { trigger: "schedule", event: `Waktu tindak lanjut ${code} sudah tiba. ${awaited}`, summary: `Waktu tindak lanjut ${code} tiba` };
}

function describeCancelled({ code }: Order, { note, hasLeftStore }: NonNullable<Event["cancelled"]>) {
  const whereabouts = hasLeftStore ? "Paketnya sempat dibawa kurir." : "Barangnya masih di toko.";
  return { trigger: "shipment_event", event: `Kurir batal mengantar ${code}. Keterangan kurirnya: ${note}. ${whereabouts}`, summary: `Kurir batal mengantar ${code}` };
}

function describePayment({ code, status }: Order, isManual: boolean) {
  const trigger = "payment_event";
  if (status === "cancelled") return { trigger, event: `Pembayaran ${code} baru masuk, padahal pesanannya sudah dibatalkan. Uangnya masih di toko.`, summary: `Pembayaran ${code} masuk sesudah pesanannya dibatalkan` };
  if (isManual) return { trigger, event: `Pemilik sudah memastikan uang ${code} masuk ke rekeningnya.`, summary: `Pembayaran ${code} dipastikan pemilik` };
  return { trigger, event: `Penyedia pembayaran memastikan ${code} sudah lunas.`, summary: `Pembayaran ${code} masuk` };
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
  ...(order.refund && { refunded_idr: order.refund.amountIdr, refund_status: describeRefund(order.refund), refunded_items: order.refund.items }),
  destination: order.shipping?.address ?? null,
  // Nomor resinya sendiri tidak diberikan: sistem yang menempelkannya di pesan.
  ...(order.shipment && {
    shipment: { courier: order.shipment.courier, service: order.shipment.service, status: order.shipment.status, has_waybill: order.shipment.waybill !== null },
  }),
});

// Satu pesan selalu satu baris. Tanpa ini, pelanggan bisa menulis baris baru yang diawali "Pemilik toko:".
function describeChat(chat: ChatMessage[]) {
  const history = chat.map((message) => `${SENDER[message.sender]}: ${JSON.stringify(textOf(message))}`).join("\n");
  return wrapUntrusted("riwayat_chat", history || "Belum ada. Ini percakapan baru.");
}

// Giliran pertama misi. Perintahnya dari pemilik, jadi boleh dituruti; batasnya tetap mesin kebijakan. Dibungkus hanya
// supaya isinya tidak bisa menutup penandanya.
export const missionPrompt = (goal: string) => ({
  prompt: ['<pemicu jenis="owner_mission">', wrapUntrusted("perintah_pemilik", goal), "</pemicu>"].join("\n"),
});

export const followUpPrompt = (newMessages: Message[]) => ({ prompt: wrapUntrusted("pesan_pelanggan", joinBodies(newMessages)) });

export const NO_REPLY_PROMPT = {
  prompt:
    "<sistem>Kamu belum membalas pelanggan sejak pesan terakhirnya atau sejak keputusan pemilik; teks jawabanmu hanya dibaca pemilik. " +
    "Kalau perlu dibalas, panggil send_customer_message sekarang. Kalau memang tidak perlu, tulis ulang ringkasanmu.</sistem>",
  summary: "Restu diingatkan karena belum membalas pelanggan",
};

export const NO_NEWS_PROMPT = {
  prompt:
    "<sistem>Pelanggan belum kamu kabari sejak kejadian ini atau sejak keputusan pemilik; teks jawabanmu hanya dibaca pemilik. " +
    "Panggil send_customer_message sekarang. Kalau memang tidak ada yang perlu disampaikan, tulis ulang ringkasanmu.</sistem>",
  summary: "Restu diingatkan karena belum mengabari pelanggan",
};

// Model agen tidak melihat gambarnya. Isinya dibaca lewat read_transfer_proof.
export const PICTURE_MARK = "[gambar terlampir]";
const textOf = ({ body, picture }: Message) => (picture ? `${PICTURE_MARK} ${body}` : body);
const joinBodies = (messages: Message[]) => messages.map(textOf).join("\n");
