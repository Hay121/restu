import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { approvals, auditLog, customers, orders, payments, refunds, shipments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { formatRupiah } from "../../lib/money.ts";
import { listOrderItems } from "./find.ts";
import { listWaitingFollowUps } from "./followup.ts";

export type OrderView = NonNullable<Awaited<ReturnType<typeof readOrder>>>;
type Event = {
  id: string;
  at: Date;
  text: string;
  actor: (typeof auditLog.$inferSelect)["actorType"] | null; // null: terjadi sebelum ada audit, jadi pelakunya tidak diketahui.
  isApproved: boolean; // Dikerjakan agen atas restu pemilik.
  action: string;
};

// Satu pesanan lengkap untuk pemilik. null bila kodenya tidak ada di toko ini.
export async function readOrder(tx: Tx, code: string) {
  const [found] = await tx
    .select({ order: orders, customer: { name: customers.displayName, phone: customers.phone } })
    .from(orders)
    .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
    .where(eq(orders.code, code));
  if (!found) return null;
  const { order, customer } = found;
  const items = await listOrderItems(tx, order.id);
  // Tagihan dan kiriman yang terakhir dibuat, karena yang lama bisa sudah kedaluwarsa atau dibatalkan kurirnya.
  const [payment] = await tx.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.createdAt)).limit(1);
  const parcels = await tx.select().from(shipments).where(eq(shipments.orderId, order.id)).orderBy(asc(shipments.createdAt));
  const shipment = parcels.at(-1);
  const [followUp] = await listWaitingFollowUps(tx, [order.id]);
  const [refund] = payment ? await tx.select().from(refunds).where(eq(refunds.paymentId, payment.id)) : [];
  const { status, createdAt, expiresAt, conversationId, subtotalIdr, discountPct, discountIdr, shippingCostIdr, totalIdr, shipping } = order;
  return {
    code,
    status,
    createdAt,
    expiresAt,
    customer,
    conversationId,
    items: items.map(({ id, name, qty, unitPriceIdr, note }) => ({ id, name, qty, unitPriceIdr, note })),
    subtotalIdr,
    discountPct,
    discountIdr,
    shippingCostIdr,
    totalIdr,
    shipping: shipping && { recipient: shipping.recipient, address: shipping.address, courier: shipping.courier, service: shipping.service },
    payment: payment
      ? { status: payment.status, amountIdr: payment.amountIdr, paidAt: payment.paidAt, url: payment.url, isSimulated: payment.provider === "mock", isManual: payment.approvalId !== null }
      : null,
    refund: refund
      ? { amountIdr: refund.amountIdr, goods: refund.items.map(({ qty, name }) => `${qty} ${name}`).join(", "), reason: refund.reason, status: refund.status, createdAt: refund.createdAt }
      : null,
    shipment: shipment
      ? {
          courier: shipment.courier,
          service: shipment.service,
          waybill: shipment.waybill,
          status: shipment.status,
          note: shipment.tracking.at(-1)?.note ?? null, // Kabar terakhir dari kurirnya sendiri.
          isSimulated: shipment.provider === "mock",
        }
      : null,
    followUp: followUp ? { at: followUp.at, note: followUp.note } : null, // Kapan agen memeriksanya lagi.
    timeline: await readTimeline(tx, order, payment, parcels),
  };
}

// Perjalanan pesanan dari audit, termasuk restu yang diminta untuknya. Pesanan contoh dibuat sebelum ada audit, jadi awal
// perjalanannya diambil dari tabelnya. Yang terjadi padanya sesudah itu tercatat seperti pesanan lain.
async function readTimeline(
  tx: Tx,
  { id, code, createdAt }: typeof orders.$inferSelect,
  payment: typeof payments.$inferSelect | undefined,
  parcels: (typeof shipments.$inferSelect)[],
): Promise<Event[]> {
  // Kartunya bisa untuk pesanan ini saja, atau untuk banyak pesan sekaligus.
  const isAboutOrder = or(sql`${approvals.args} ->> 'order_code' = ${code}`, sql`${approvals.args} -> 'messages' @> ${JSON.stringify([{ order_code: code }])}::jsonb`);
  const cards = await tx.select({ id: approvals.id }).from(approvals).where(isAboutOrder);
  const audits = await tx
    .select()
    .from(auditLog)
    .where(
      or(
        and(eq(auditLog.entityType, "order"), eq(auditLog.entityId, id)),
        and(eq(auditLog.entityType, "approval"), inArray(auditLog.entityId, cards.map((card) => card.id))),
      ),
    )
    .orderBy(asc(auditLog.id));
  const events: Event[] = audits.map((row) => ({
    id: `${row.id}`,
    at: row.createdAt,
    text: row.summary,
    actor: row.actorType,
    isApproved: typeof row.data.approval_id === "string",
    action: row.action,
  }));

  const timesAudited = (...actions: string[]) => audits.filter(({ action }) => actions.includes(action)).length;
  const add = (action: string, at: Date, text: string) => events.push({ id: `${action}-${at.getTime()}`, at, text, actor: null, isApproved: false, action });
  if (timesAudited("order.draft_saved") === 0) add("order.draft_saved", createdAt, "Pesanan dibuat");
  if (payment?.paidAt && timesAudited("order.paid", "order.paid_late") === 0) add("order.paid", payment.paidAt, `Pembayaran ${formatRupiah(payment.amountIdr)} diterima`);
  // Kiriman contoh selalu lebih tua daripada yang dipesan agen.
  for (const parcel of parcels.slice(0, parcels.length - timesAudited("order.courier_booked"))) {
    add("order.shipped", parcel.createdAt, `Paket diserahkan ke kurir, resi ${parcel.waybill ?? "menyusul"}`);
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}
