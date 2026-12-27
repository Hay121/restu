import { and, count, desc, eq, getTableColumns, ne, sql, sum } from "drizzle-orm";
import { customers, orders, payments, refunds } from "../../db/schema.ts";
import type { REFUND_STATUSES } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { applyDiscount, formatRupiah } from "../../lib/money.ts";
import { recordAudit } from "../audit/record.ts";
import { returnToStock } from "../catalog/stock.ts";
import { findCustomer } from "../customers/find.ts";
import { BusinessError } from "../errors.ts";
import { countRefusals, isWithin, listOrderItems, type OrderReach } from "../orders/find.ts";
import { moveOrder } from "../orders/status.ts";
import { findActiveShipment, findCancelledShipment, isInStore, type Shipment } from "../shipping/shipment.ts";

type Order = typeof orders.$inferSelect;
type Payment = typeof payments.$inferSelect;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
type Goods = { productId: string; sku: string; name: string; qty: number; unitPriceIdr: number };
type Wanted = { sku: string; qty: number };

const REFUND_STATE: Record<RefundStatus, string> = {
  pending: "masih diproses penyedianya, jadi belum sampai ke pelanggan",
  succeeded: "sudah dikembalikan",
  failed: "gagal di penyedianya, jadi uangnya masih di toko",
};
const SENT_BY_OWNER = "sudah dicatat, dan pemilik yang mengirimnya sendiri lewat transfer, jadi belum tentu sudah sampai";

// Keadaan dananya dalam kalimat untuk agen, supaya yang belum pasti sampai tidak disebut sudah kembali.
// isManual: dulu dibayar ke rekening pemilik, jadi Restu hanya mencatatnya.
export const describeRefund = ({ status, isManual }: { status: RefundStatus; isManual: boolean }) => (isManual ? SENT_BY_OWNER : REFUND_STATE[status]);

// Dana yang benar-benar keluar, untuk kueri yang ikut membaca refunds. Yang gagal di penyedianya masih ada di toko.
export const returnedIdr = sql<number>`case when ${refunds.status} = 'failed' then 0 else ${payments.refundedIdr} end`;

export type RefundPlan = {
  order: Order;
  payment: Payment;
  goods: Goods[];
  amountIdr: number;
  isManual: boolean; // Uangnya dulu masuk ke rekening pemilik, jadi bukan penyedianya yang mengembalikan.
  isWhole: boolean; // Seluruh barangnya, jadi pesanannya ditutup.
  courier: Shipment | null; // Sudah dipesan, tetapi paketnya belum dijemput.
  isCourierStopped: boolean; // Sudah dibatalkan toko, jadi tinggal dananya yang belum kembali.
  isInStore: boolean; // Barangnya belum pernah keluar, jadi bisa kembali ke stok.
  history: Awaited<ReturnType<typeof readRefundHistory>>;
  customerName: string;
};

// Rencana refund, atau problem bila tidak ada pembayaran yang boleh dikembalikan (INV-03).
export async function planRefund(tx: Tx, request: { reach: OrderReach; code?: string; items?: Wanted[] }): Promise<RefundPlan | { problem: string }> {
  const { reach, code, items } = request;
  const isWholeStore = reach === "whole_store";
  if (isWholeStore && !code) throw new BusinessError("ORDER_CODE_REQUIRED", "Isi order_code. Cari dulu pesanannya.");
  const paid = await listPaid(tx, reach);
  const open = paid.filter(({ payment }) => payment.refundedIdr === 0);
  if (!code && open.length > 0) throw new BusinessError("ORDER_CODE_REQUIRED", await askWhichOrder(tx, open));

  // Pesanan orang lain, pesanan karangan, dan pesanan yang belum dibayar dijawab dengan kalimat yang sama (INV-06).
  const bill = paid.find(({ order }) => order.code === code);
  if (!bill) return { problem: `Tidak ada pembayaran ${isWholeStore ? "di toko ini" : "pelanggan ini"}${code ? ` untuk ${code}` : ""} yang bisa dikembalikan.` };
  const { order, payment } = bill;
  if (payment.refundedIdr > 0) return { problem: await describePastRefund(tx, order, payment) };

  const ordered = mergeBySku(await listOrderItems(tx, order.id));
  const goods = items ? pickGoods(order, ordered, items) : ordered;
  if (!goods) return { problem: `Refund melebihi jumlah yang dibayar: ${order.code} berisi ${contentsOf(ordered)}.` };
  const isWhole = countGoods(goods) === countGoods(ordered);
  return {
    order,
    payment,
    goods,
    isWhole,
    isManual: payment.approvalId !== null,
    amountIdr: isWhole ? payment.amountIdr : priceOf(goods, order),
    courier: order.status === "processing" ? await findActiveShipment(tx, order.id) : null,
    isCourierStopped: order.status === "paid" && (await findCancelledShipment(tx, order.id))?.isByStore === true,
    isInStore: await isInStore(tx, order),
    history: await readRefundHistory(tx, order),
    customerName: (await findCustomer(tx, order.customerId)).displayName,
  };
}

// Satu pembayaran punya paling banyak satu refund.
export async function findRefund(tx: Tx, paymentId: string) {
  const [refund] = await tx.select().from(refunds).where(eq(refunds.paymentId, paymentId));
  return refund ?? null;
}

async function describePastRefund(tx: Tx, { code }: Order, { id, refundedIdr, approvalId }: Payment): Promise<string> {
  const { status = "succeeded" } = (await findRefund(tx, id)) ?? {};
  const amount = formatRupiah(refundedIdr);
  if (approvalId) return `Refund ${amount} untuk ${code} ${SENT_BY_OWNER}. Satu pembayaran hanya bisa dikembalikan satu kali.`;
  if (status === "succeeded") return `Dana ${code} sudah pernah dikembalikan ${amount}. Satu pembayaran hanya bisa dikembalikan satu kali.`;
  const next = status === "pending" ? "Tidak perlu diajukan lagi." : "Pemilik yang harus mengurusnya di penyedia pembayarannya; beri tahu ia dengan ask_owner.";
  return `Refund ${amount} untuk ${code} ${REFUND_STATE[status]}. ${next}`;
}

const listPaid = (tx: Tx, reach: OrderReach) =>
  tx
    .select({ order: orders, payment: payments })
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .where(and(isWithin(reach), eq(payments.status, "paid")))
    .orderBy(desc(payments.paidAt));

async function askWhichOrder(tx: Tx, bills: { order: Order; payment: Payment }[]) {
  const lines: string[] = [];
  for (const { order, payment } of bills) {
    const goods = mergeBySku(await listOrderItems(tx, order.id));
    lines.push(`${order.code}: ${contentsOf(goods)}, dibayar ${formatRupiah(payment.amountIdr)}`);
  }
  return `Isi order_code. Kalau pelanggan belum menyebut pesanannya, tanyakan dulu. Yang sudah dibayar:\n${lines.join("\n")}`;
}

// null bila yang diminta lebih banyak dari isi pesanannya.
function pickGoods(order: Order, ordered: Goods[], wanted: Wanted[]): Goods[] | null {
  const goods = mergeBySku(wanted).map(({ sku, qty }) => {
    const line = ordered.find((other) => other.sku === sku);
    if (!line) throw new BusinessError("UNKNOWN_ITEM", `${sku} tidak ada di pesanan ${order.code}. Isinya ${contentsOf(ordered)}.`);
    return { ...line, qty, isTooMany: qty > line.qty };
  });
  return goods.some(({ isTooMany }) => isTooMany) ? null : goods;
}

// Harga barangnya saja, sesudah diskon yang dulu diberikan. Ongkirnya sudah terpakai untuk barang yang lain.
function priceOf(goods: Goods[], { discountPct }: Order): number {
  const subtotalIdr = goods.reduce((total, { qty, unitPriceIdr }) => total + qty * unitPriceIdr, 0);
  return applyDiscount({ subtotalIdr, discountPct, shippingCostIdr: 0 }).totalIdr;
}

const countGoods = (goods: Goods[]) => goods.reduce((total, { qty }) => total + qty, 0);
const contentsOf = (goods: Goods[]) => goods.map(({ qty, name, sku }) => `${qty} ${name} (${sku})`).join(", ");

// Satu produk bisa ditulis di dua baris, misalnya digiling dan biji utuh.
function mergeBySku<Line extends Wanted>(lines: Line[]): Line[] {
  const merged = new Map<string, Line>();
  for (const line of lines) merged.set(line.sku, { ...line, qty: line.qty + (merged.get(line.sku)?.qty ?? 0) });
  return [...merged.values()];
}

// Yang perlu ditimbang pemilik: refund yang pernah diterima pelanggan ini, dan penolakan untuk pesanan ini.
async function readRefundHistory(tx: Tx, { customerId, code }: Order) {
  const [past] = await tx
    .select({ times: count(), totalIdr: sum(refunds.amountIdr).mapWith(Number) })
    .from(refunds)
    .innerJoin(payments, and(eq(payments.tenantId, refunds.tenantId), eq(payments.id, refunds.paymentId)))
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .where(and(eq(orders.customerId, customerId), ne(refunds.status, "failed")));
  return { times: past?.times ?? 0, totalIdr: past?.totalIdr ?? 0, refusals: await countRefusals(tx, "issue_refund", code) };
}

type RefundRecord = {
  paymentId: string;
  amountIdr: number; // Bisa lebih kecil dari rencananya bila diubah pemilik.
  goods: Goods[];
  isWhole: boolean;
  reason: string;
  providerRef: string;
  status: RefundStatus; // Menurut penyedianya, atau pemilik yang mengirimnya sendiri.
  approvalId: string | null;
  plannedCourierId?: string | null; // Kurir yang sudah diketahui saat refund-nya direncanakan.
};

// Mencatat dana yang sudah dikembalikan. Nasib pesanan dan stoknya mengikuti barangnya, bukan nominalnya:
// pemilik yang mengembalikan sebagian dana untuk seluruh barang tetap menutup pesanannya.
// isCourierUnplanned: run lain memesan kurirnya selagi dananya dikirim, jadi barangnya bisa saja telanjur berangkat.
export async function recordRefund(tx: Tx, record: RefundRecord): Promise<{ isCourierUnplanned: boolean }> {
  const { paymentId, amountIdr, goods, isWhole, reason, providerRef, status, approvalId, plannedCourierId = null } = record;
  // Pesanannya dikunci lebih dulu, seperti saat dilunasi, supaya kedua transaksi tidak saling menunggu.
  const [order] = await tx
    .select(getTableColumns(orders))
    .from(orders)
    .innerJoin(payments, and(eq(payments.tenantId, orders.tenantId), eq(payments.orderId, orders.id)))
    .where(eq(payments.id, paymentId))
    .for("no key update", { of: orders });
  const isOpen = and(eq(payments.id, paymentId), eq(payments.status, "paid"), eq(payments.refundedIdr, 0));
  const marked = await tx.update(payments).set({ refundedIdr: amountIdr }).where(isOpen).returning({ id: payments.id });
  if (!order || marked.length === 0) throw new BusinessError("ALREADY_REFUNDED", "Pembayaran ini belum lunas atau baru saja dikembalikan.");

  const { tenantId, id: orderId } = order;
  const items = goods.map(({ sku, name, qty }) => ({ sku, name, qty }));
  await tx.insert(refunds).values({ tenantId, paymentId, amountIdr, items, reason, providerRef, status, approvalId });
  const courier = order.status === "processing" ? await findActiveShipment(tx, orderId) : null;
  const isCourierUnplanned = courier !== null && courier.id !== plannedCourierId;
  const mayBeSold = !isCourierUnplanned && (await isInStore(tx, order));
  if (isWhole) await moveOrder(tx, orderId, "refunded");
  if (mayBeSold) await returnToStock(tx, { tenantId, orderId, actor: "agent" }, goods);
  await tx
    .update(customers)
    .set({ totalSpentIdr: sql`${customers.totalSpentIdr} - ${amountIdr}` })
    .where(eq(customers.id, order.customerId));
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    action: "order.refunded",
    entityType: "order",
    entityId: orderId,
    summary: `Refund ${formatRupiah(amountIdr)} dibuat untuk ${order.code}`,
    data: { refund_idr: amountIdr, approval_id: approvalId },
  });
  return { isCourierUnplanned };
}

// Kepastian dari penyedianya untuk refund yang tadinya masih diproses. null bila memang sudah tercatat.
export async function settleRefund(tx: Tx, { tenantId, refundId, status }: { tenantId: string; refundId: string; status: Exclude<RefundStatus, "pending"> }) {
  const isWaiting = and(eq(refunds.id, refundId), eq(refunds.status, "pending"));
  const [refund] = await tx.update(refunds).set({ status }).where(isWaiting).returning();
  if (!refund) return null;
  const [order] = await tx
    .select(getTableColumns(orders))
    .from(orders)
    .innerJoin(payments, and(eq(payments.tenantId, orders.tenantId), eq(payments.orderId, orders.id)))
    .where(eq(payments.id, refund.paymentId));
  if (!order) throw new Error("Pesanan refund ini tidak ditemukan.");
  if (status === "failed") {
    await tx.update(customers).set({ totalSpentIdr: sql`${customers.totalSpentIdr} + ${refund.amountIdr}` }).where(eq(customers.id, order.customerId));
  }
  await recordAudit(tx, {
    tenantId,
    actorType: "system",
    action: `order.refund_${status}`,
    entityType: "order",
    entityId: order.id,
    summary: `Refund ${formatRupiah(refund.amountIdr)} untuk ${order.code} ${status === "succeeded" ? "sudah sampai" : "gagal di penyedianya"}`,
  });
  return order;
}
