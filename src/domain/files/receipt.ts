import { and, eq } from "drizzle-orm";
import { files, tenants, type orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";
import { findCustomer } from "../customers/find.ts";
import { BusinessError } from "../errors.ts";
import { listOrderItems } from "../orders/find.ts";
import { findLatestPayment } from "../payments/bill.ts";
import { findRefund } from "../payments/refund.ts";

type Order = typeof orders.$inferSelect;

// Isi satu kuitansi. Semuanya dari catatan toko, tidak ada yang ditulis model (INV-01).
export type Receipt = {
  store: { name: string; address: string; phone: string };
  orderCode: string;
  customerName: string;
  paidAt: Date;
  issuedAt: Date;
  method: "xendit" | "mock" | "manual"; // manual: uangnya dipastikan pemilik, bukan penyedia pembayaran.
  isSimulated: boolean;
  items: { name: string; qty: number; unitPriceIdr: number }[];
  subtotalIdr: number;
  discountPct: number;
  discountIdr: number;
  shippingCostIdr: number;
  paidIdr: number;
  refundedIdr: number;
};

export async function readReceipt(tx: Tx, order: Order, now: Date): Promise<Receipt> {
  const payment = await findLatestPayment(tx, order.id);
  if (!payment?.paidAt) throw new BusinessError("NOT_PAID", `Pesanan ${order.code} belum lunas, jadi belum bisa dibuatkan kuitansi.`);
  if (order.status === "cancelled" || order.status === "refunded") {
    throw new BusinessError("ORDER_CLOSED", `Pesanan ${order.code} sudah batal atau dananya sudah dikembalikan, jadi tidak dibuatkan kuitansi.`);
  }
  const [store] = await tx.select().from(tenants);
  if (!store) throw new Error("Tokonya tidak ditemukan.");
  return {
    store: { name: store.name, address: store.originAddress, phone: store.phone },
    orderCode: order.code,
    customerName: (await findCustomer(tx, order.customerId)).displayName,
    paidAt: payment.paidAt,
    issuedAt: now,
    method: payment.approvalId ? "manual" : payment.provider,
    // Di toko demo tidak pernah ada uang sungguhan, lewat jalan apa pun pesanannya menjadi lunas.
    isSimulated: store.kind !== "real" || (payment.provider === "mock" && !payment.approvalId),
    items: (await listOrderItems(tx, order.id)).map(({ name, qty, unitPriceIdr }) => ({ name, qty, unitPriceIdr })),
    subtotalIdr: order.subtotalIdr,
    discountPct: order.discountPct,
    discountIdr: order.discountIdr,
    shippingCostIdr: order.shippingCostIdr,
    paidIdr: payment.amountIdr,
    refundedIdr: (await findRefund(tx, payment.id))?.status === "failed" ? 0 : payment.refundedIdr,
  };
}

export async function findReceipt(tx: Tx, orderId: string) {
  const [file] = await tx.select().from(files).where(and(eq(files.orderId, orderId), eq(files.kind, "receipt")));
  return file ?? null;
}

export async function requireReceipt(tx: Tx, { id, code }: Pick<Order, "id" | "code">) {
  const file = await findReceipt(tx, id);
  if (file) return file;
  throw new BusinessError("NO_RECEIPT", `Kuitansi ${code} belum ada. Buat dulu dengan create_document kalau kamu punya alat itu. Kalau tidak, kirim pesannya tanpa receipt_for.`);
}

export const receiptName = (orderCode: string) => `kuitansi-${orderCode}.pdf`;

type NewReceipt = { tenantId: string; runId: string; approvalId: string | null; order: Pick<Order, "id" | "code">; content: Buffer };

// Dua run bisa membuatnya bersamaan. Yang kedua memakai kuitansi yang sudah ada.
export async function saveReceipt(tx: Tx, { tenantId, runId, approvalId, order, content }: NewReceipt) {
  const receipt = { tenantId, kind: "receipt", orderId: order.id, runId, name: receiptName(order.code), mime: "application/pdf", content } as const;
  const [saved] = await tx.insert(files).values(receipt).onConflictDoNothing().returning({ id: files.id });
  if (!saved) return;
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    actorId: runId,
    action: "order.receipt_issued",
    entityType: "order",
    entityId: order.id,
    summary: `Kuitansi ${order.code} dibuat`,
    ...(approvalId && { data: { approval_id: approvalId } }),
  });
}
