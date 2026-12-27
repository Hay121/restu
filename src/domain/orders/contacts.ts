import { and, asc, eq, inArray, max, ne, sql } from "drizzle-orm";
import { auditLog, conversations, customers, orderItems, orders, payments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";
import { openConversation, saveAgentMessage } from "../conversations/messages.ts";

export const ORDER_MESSAGED = "order.messaged"; // Pesan yang dimulai toko, bukan balasan.

export type Contact = NonNullable<ReturnType<Awaited<ReturnType<typeof readContacts>>["get"]>>;

// Yang perlu diketahui sebelum pemesannya dihubungi, untuk banyak pesanan sekaligus. Kuncinya kode pesanan.
export async function readContacts(tx: Tx, codes: string[]) {
  const isOpenChat = and(eq(conversations.tenantId, orders.tenantId), eq(conversations.customerId, orders.customerId), ne(conversations.status, "closed"));
  const rows = await tx
    .select({ order: orders, customerName: customers.displayName, isBlocked: customers.isBlocked, chatStatus: conversations.status })
    .from(orders)
    .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
    .leftJoin(conversations, isOpenChat)
    .where(inArray(orders.code, codes));
  const ids = rows.map(({ order }) => order.id);
  const items = await tx.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.name));
  const openBills = await tx
    .select({ orderId: payments.orderId, url: payments.url })
    .from(payments)
    .where(and(inArray(payments.orderId, ids), eq(payments.status, "pending")));
  // Per orang, bukan per pesanan: yang tidak ingin dihubungi terus-menerus itu orangnya.
  const messaged = await tx
    .select({ customerId: orders.customerId, at: max(auditLog.createdAt) })
    .from(auditLog)
    .innerJoin(orders, sql`${orders.id}::text = ${auditLog.entityId}`)
    .where(and(eq(auditLog.action, ORDER_MESSAGED), inArray(orders.customerId, rows.map(({ order }) => order.customerId))))
    .groupBy(orders.customerId);
  return new Map(
    rows.map(({ order, chatStatus, ...customer }) => [
      order.code,
      {
        ...customer,
        order,
        items: items.filter(({ orderId }) => orderId === order.id),
        isTakenOver: chatStatus === "human",
        payUrl: openBills.find(({ orderId }) => orderId === order.id)?.url ?? null, // Hanya tagihan yang masih menunggu dibayar.
        lastMessagedAt: messaged.find(({ customerId }) => customerId === order.customerId)?.at ?? null,
      },
    ]),
  );
}

// Mengapa toko tidak boleh menghubunginya lebih dulu, atau null bila boleh.
export function contactProblem({ isBlocked, isTakenOver }: Pick<Contact, "isBlocked" | "isTakenOver">): string | null {
  if (isBlocked) return "pelanggannya diblokir";
  return isTakenOver ? "percakapannya sedang diambil alih" : null;
}

type OrderMessage = { tenantId: string; runId: string; approvalId: string | null; contact: Contact; text: string };

export async function messageAboutOrder(tx: Tx, { tenantId, runId, approvalId, contact: { order, customerName }, text }: OrderMessage) {
  const conversationId = await openConversation(tx, { tenantId, customerId: order.customerId });
  await saveAgentMessage(tx, { tenantId, conversationId, runId, text });
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    actorId: runId,
    action: ORDER_MESSAGED,
    entityType: "order",
    entityId: order.id,
    summary: `Pesan soal pesanan ${order.code} dikirim ke ${customerName}`,
    data: { approval_id: approvalId },
  });
}
