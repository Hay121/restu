import { and, desc, eq, getTableColumns, inArray, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";
import { agentRuns, approvals, customers, orderItems, orders, payments, type shipments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import { formatRupiah } from "../../lib/money.ts";
import { recordAudit } from "../audit/record.ts";
import { turnReservationIntoSale } from "../catalog/stock.ts";
import { BusinessError } from "../errors.ts";
import { moveOrder } from "../orders/status.ts";

type Order = typeof orders.$inferSelect;
type Bill = {
  tenantId: string;
  orderId: string;
  amountIdr: number;
  expiresAt: Date;
  provider: "xendit" | "mock";
  providerRef: string;
  url: string;
};

export function billingProblem(order: Pick<Order, "code" | "status" | "shipping">): string | null {
  if (order.status === "awaiting_payment") return `Pesanan ${order.code} sudah ditagih dan menunggu dibayar. Cukup kirim ulang tautannya.`;
  if (order.status === "cancelled") return `Pesanan ${order.code} sudah dibatalkan. Kalau pelanggan masih mau, simpan draf baru.`;
  if (order.status !== "draft") return `Pesanan ${order.code} bukan draf, jadi tidak bisa ditagih lagi.`;
  if (!order.shipping) return `Alamat tujuan atau ongkir ${order.code} belum lengkap. Lengkapi drafnya, lalu tagih lagi.`;
  return null;
}

// Menyimpan tagihan yang tautannya sudah dibuat penyedia. Isi draf bisa saja berubah selama tautan
// dibuat, jadi keadaannya diperiksa lagi setelah barisnya dikunci.
export async function createBill(tx: Tx, { tenantId, orderId, amountIdr, expiresAt, ...link }: Bill) {
  const order = await moveOrder(tx, orderId, "awaiting_payment", expiresAt);
  if (!order?.shipping) throw new BusinessError("NOT_BILLABLE", "Pesanan ini sudah ditagih, dibatalkan, atau belum lengkap.");
  if (order.totalIdr !== amountIdr) {
    throw new BusinessError("ORDER_CHANGED", `Total ${order.code} sudah berubah menjadi ${formatRupiah(order.totalIdr)}.`);
  }

  await tx.insert(payments).values({ tenantId, orderId, amountIdr, ...link });
  await tx.update(customers).set({ orderCount: sql`${customers.orderCount} + 1` }).where(eq(customers.id, order.customerId));
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    action: "order.billed",
    entityType: "order",
    entityId: orderId,
    summary: `Tagihan ${order.code} sebesar ${formatRupiah(amountIdr)} dibuat`,
  });
}

// approvalId: restu pemilik yang memastikan uangnya masuk ke rekeningnya. Tanpa itu, yang memastikan penyedianya.
export type Settlement = { tenantId: string; orderId: string; now: Date; approvalId?: string };

// Satu-satunya jalan menuju lunas (INV-05). Pemanggilnya sudah mendapat jawaban "paid" dari penyedia, atau restu pemilik.
// Boleh dipanggil berkali-kali atau bersamaan: hanya satu yang mendapat jawaban selain null.
// "late" berarti pesanannya sudah dibatalkan saat uangnya masuk. Uangnya tetap dicatat, karena memang ada di penyedianya.
export async function markPaid(tx: Tx, { tenantId, orderId, now, approvalId }: Settlement): Promise<"paid" | "late" | null> {
  const order = await moveOrder(tx, orderId, "paid");
  if (!order && approvalId) return null; // Yang direstui pemilik pesanan yang masih menunggu, bukan yang sudah batal.
  const [payment] = await tx
    .update(payments)
    .set({ status: "paid", paidAt: now, ...(approvalId && { approvalId, linkClosedAt: now }) })
    .where(and(eq(payments.orderId, orderId), ne(payments.status, "paid")))
    .returning({ amountIdr: payments.amountIdr });
  if (!payment) return null;

  if (order) {
    const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    await turnReservationIntoSale(tx, { tenantId, orderId, actor: "system" }, lines);
  }
  const [{ code, customerId } = { code: "", customerId: "" }] = await tx.select().from(orders).where(eq(orders.id, orderId));
  await tx
    .update(customers)
    .set({ totalSpentIdr: sql`${customers.totalSpentIdr} + ${payment.amountIdr}` })
    .where(eq(customers.id, customerId));
  await recordAudit(tx, {
    tenantId,
    actorType: approvalId ? "agent" : "system",
    action: order ? "order.paid" : "order.paid_late",
    entityType: "order",
    entityId: orderId,
    summary: order
      ? `Pesanan ${code} lunas ${formatRupiah(payment.amountIdr)}${approvalId ? ", dicatat manual" : ""}`
      : `Pembayaran ${code} ${formatRupiah(payment.amountIdr)} masuk sesudah pesanannya dibatalkan`,
    ...(approvalId && { data: { approval_id: approvalId } }),
  });
  return order ? "paid" : "late";
}

// Tagihan yang tautannya sudah tidak boleh dibayar: pesanannya diganti, dibatalkan, atau lewat waktu. Yang lewat waktu
// ditunggu selama pemilik masih mencocokkan rekeningnya, atau restunya belum sempat dikerjakan. Kalau tidak, restunya datang
// ke pesanan yang sudah batal.
export function listOldBills(tx: Tx, now: Date) {
  const working = tx.select({ id: agentRuns.id }).from(agentRuns).where(eq(agentRuns.status, "running"));
  const isOpen = or(eq(approvals.status, "pending"), and(eq(approvals.status, "approved"), inArray(approvals.runId, working)));
  const isBeingChecked = and(isOpen, eq(approvals.toolName, "confirm_payment_manually"), sql`${approvals.args} ->> 'order_code' = ${orders.code}`);
  const isOverdue = and(eq(payments.status, "pending"), lte(orders.expiresAt, now), notExists(tx.select({ id: approvals.id }).from(approvals).where(isBeingChecked)));
  return tx
    .select(getTableColumns(payments))
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .where(and(isNull(payments.linkClosedAt), or(eq(payments.status, "expired"), isOverdue)));
}

export const markLinkClosed = (tx: Tx, paymentId: string) => tx.update(payments).set({ linkClosedAt: sql`now()` }).where(eq(payments.id, paymentId));

type Fulfilment = {
  status: Order["status"];
  payment: Pick<typeof payments.$inferSelect, "status" | "refundedIdr"> | null;
  shipment: Pick<typeof shipments.$inferSelect, "announcedAt"> | null;
};

// Sudah dibayar, tetapi toko masih berutang sesuatu ke pelanggannya: kurirnya belum dipesan, nomor resinya belum dikabarkan,
// atau pesanannya batal dan uangnya masih di toko.
export const isOwed = ({ status, payment, shipment }: Fulfilment) =>
  status === "paid" || (status === "processing" && shipment?.announcedAt === null) || (status === "cancelled" && payment?.status === "paid" && payment.refundedIdr === 0);

// Tautan yang boleh dikirim ke pelanggan: hanya milik tagihan yang masih menunggu dibayar.
export async function requireOpenBill(tx: Tx, order: Pick<Order, "id" | "code">) {
  const payment = await findLatestPayment(tx, order.id);
  if (payment?.status !== "pending" || !payment.url) {
    throw new BusinessError("NO_OPEN_BILL", `Pesanan ${order.code} tidak punya tagihan yang masih bisa dibayar.`);
  }
  return { ...payment, url: payment.url };
}

// Baris penutup pesan yang meminta pembayaran. Tagihan simulasi hanya menyimpan path-nya.
export const payLine = (url: string) => `Bayar di sini: ${new URL(url, env().APP_URL).href}`;

// Tagihan yang masih dikira agen belum lunas: memang belum, atau sudah dibayar tanpa sepengetahuannya.
// believedUnpaid berisi kode pesanan yang terakhir kali dibaca agen sebagai belum dibayar. Yang sudah lunas didahulukan.
export async function findBillBelievedUnpaid(tx: Tx, customerId: string, believedUnpaid: string[]) {
  const paidUnnoticed = and(eq(payments.status, "paid"), inArray(orders.code, believedUnpaid));
  const [bill] = await tx
    .select({ orderCode: orders.code, ...getTableColumns(payments) })
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .where(and(eq(orders.customerId, customerId), or(eq(payments.status, "pending"), paidUnnoticed)))
    .orderBy(payments.paidAt)
    .limit(1);
  return bill ?? null;
}

export async function findLatestPayment(tx: Tx, orderId: string) {
  const [payment] = await tx
    .select()
    .from(payments)
    .where(eq(payments.orderId, orderId))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  return payment ?? null;
}
