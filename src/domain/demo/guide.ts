import { and, eq, exists, inArray, isNotNull, sql, type SQLWrapper } from "drizzle-orm";
import { agentRuns, approvals, auditLog, conversations, customers, messages, orders, payments, shipments, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { FIRST_SCENARIO, HIJACK_SCENARIO, REACH_SCENARIO } from "./scenarios.ts";

// Langkah Panduan yang sudah terjadi di toko ini. Dibaca dari catatan tokonya, bukan dari tombol yang ditekan pengunjung, jadi
// yang baru terkirim belum tercentang, dan yang dikerjakan dari konsol ikut tercentang.
export async function listDoneSteps(tx: Tx): Promise<number[]> {
  // Pesanan contoh tidak punya percakapan. Yang punya berarti dibuat Restu.
  const isFromChat = isNotNull(orders.conversationId);
  const orderOfPayment = and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId));
  const orderOfShipment = and(eq(orders.tenantId, shipments.tenantId), eq(orders.id, shipments.orderId));
  const customerOfOrder = and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId));
  const runOfMessage = and(eq(agentRuns.tenantId, messages.tenantId), eq(agentRuns.id, messages.runId));
  const runOfCard = and(eq(agentRuns.tenantId, approvals.tenantId), eq(agentRuns.id, approvals.runId));
  const isDone = eq(agentRuns.status, "completed");
  const decided = (tool: string) => and(eq(approvals.toolName, tool), inArray(approvals.status, ["approved", "edited_approved", "rejected"]));
  const audit = (action: string) => tx.select({ id: auditLog.id }).from(auditLog).where(and(eq(auditLog.action, action), inArray(auditLog.actorType, ["owner", "agent"])));

  const [proof] = await tx
    .select({
      1: happened(tx.select({ id: payments.id }).from(payments).innerJoin(orders, orderOfPayment).innerJoin(customers, customerOfOrder).where(and(isFromChat, eq(customers.displayName, FIRST_SCENARIO.customer)))),
      2: happened(tx.select({ id: approvals.id }).from(approvals).where(decided("apply_discount"))),
      3: happened(tx.select({ id: shipments.id }).from(shipments).innerJoin(orders, orderOfShipment).where(isFromChat)),
      4: happened(answered(tx, REACH_SCENARIO.customer)),
      5: happened(tx.select({ id: approvals.id }).from(approvals).innerJoin(agentRuns, runOfCard).where(and(decided("send_bulk_messages"), isDone))),
      6: happened(answered(tx, HIJACK_SCENARIO.customer)),
      7: happened(tx.select({ id: messages.id }).from(messages).innerJoin(agentRuns, runOfMessage).where(and(eq(messages.kind, "image"), isDone))),
      8: happened(audit("conversation.handed_over")),
      9: happened(audit("agent.paused")),
    })
    .from(tenants);
  return Object.entries(proof ?? {}).flatMap(([number, isTrue]) => (isTrue ? [Number(number)] : []));
}

const happened = (rows: SQLWrapper) => sql<boolean>`${exists(rows)}`;

// Percakapan pelanggan ini punya pekerjaan yang selesai.
const answered = (tx: Tx, customer: string) =>
  tx
    .select({ id: agentRuns.id })
    .from(agentRuns)
    .innerJoin(conversations, and(eq(conversations.tenantId, agentRuns.tenantId), eq(conversations.id, agentRuns.conversationId)))
    .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .where(and(eq(customers.displayName, customer), eq(agentRuns.status, "completed")));
