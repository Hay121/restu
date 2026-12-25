import { and, asc, eq, inArray, lte, notExists, sql } from "drizzle-orm";
import { agentRuns, customers, orderItems, orders, payments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";
import { lockProducts } from "../catalog/find.ts";
import { changeReservation } from "../catalog/stock.ts";
import { moveOrder } from "./status.ts";

type Cancellation = { tenantId: string; orderId: string; actor: "agent" | "system"; why: string; approvalId?: string | null };

// Membatalkan pesanan yang belum dibayar: tagihannya ditutup dan stoknya dilepas, semuanya dalam satu transaksi. false berarti
// tidak ada yang berubah, karena pesanannya sudah dibayar atau sudah batal.
export async function cancelOrder(tx: Tx, { tenantId, orderId, actor, why, approvalId = null }: Cancellation): Promise<boolean> {
  const order = await moveOrder(tx, orderId, "cancelled");
  if (!order) return false;

  const closedBills = await tx
    .update(payments)
    .set({ status: "expired" })
    .where(and(eq(payments.orderId, orderId), eq(payments.status, "pending")))
    .returning({ id: payments.id });
  const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  await changeReservation(tx, { tenantId, orderId, actor }, lines, []);
  if (closedBills.length > 0) {
    // order_count hanya menghitung pesanan yang pernah ditagih dan tidak dibatalkan.
    await tx.update(customers).set({ orderCount: sql`${customers.orderCount} - 1` }).where(eq(customers.id, order.customerId));
  }
  await recordAudit(tx, {
    tenantId,
    actorType: actor,
    action: "order.cancelled",
    entityType: "order",
    entityId: orderId,
    summary: `Pesanan ${order.code} dibatalkan: ${why}`,
    ...(approvalId && { data: { approval_id: approvalId } }),
  });
  return true;
}

// Draf yang ditinggal pelanggan tidak boleh menahan stok selamanya. Barisnya dikunci saat dibaca: draf yang sedang
// ditagih atau diperbarui run lain ditunggu dulu, lalu dilewati bila ternyata sudah tidak kedaluwarsa. Draf yang
// percakapannya masih dikerjakan agen atau menunggu keputusan pemilik belum ditinggal.
export async function cancelExpiredDrafts(tx: Tx, tenantId: string, now: Date) {
  const activeRun = tx
    .select({ id: agentRuns.id })
    .from(agentRuns)
    .where(and(eq(agentRuns.conversationId, orders.conversationId), inArray(agentRuns.status, ["running", "waiting_approval"])));
  const expired = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "draft"), lte(orders.expiresAt, now), notExists(activeRun)))
    .orderBy(asc(orders.id))
    .for("no key update");
  if (expired.length === 0) return;

  // Barang dari semua draf dikunci sekaligus, supaya urutannya tidak terbalik dengan transaksi lain.
  const lines = await tx.select().from(orderItems).where(inArray(orderItems.orderId, expired.map(({ id }) => id)));
  await lockProducts(tx, lines.map((line) => line.productId));
  for (const { id } of expired) {
    await cancelOrder(tx, { tenantId, orderId: id, actor: "system", why: "draf ditinggal terlalu lama" });
  }
}
