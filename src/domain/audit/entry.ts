import { and, eq, inArray } from "drizzle-orm";
import { auditLog, conversations, customers, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { actionLabel } from "./actions.ts";

export type AuditEntry = Awaited<ReturnType<typeof toEntries>>[number];

// Baris audit yang siap dibaca pemilik. Barisnya hanya menyimpan id, jadi kode pesanan dan nama pelanggannya dicari di sini.
export async function toEntries(tx: Tx, rows: (typeof auditLog.$inferSelect)[]) {
  const idsOf = (type: string) => [...new Set(rows.filter(({ entityType }) => entityType === type).map(({ entityId }) => entityId))];
  const codes = await tx.select({ id: orders.id, code: orders.code }).from(orders).where(inArray(orders.id, idsOf("order")));
  const names = await tx.select({ id: customers.id, name: customers.displayName }).from(customers).where(inArray(customers.id, idsOf("customer")));
  const chatNames = await tx
    .select({ id: conversations.id, name: customers.displayName })
    .from(conversations)
    .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .where(inArray(conversations.id, idsOf("conversation")));
  const codeOf = new Map(codes.map(({ id, code }) => [id, code]));
  const nameOf = new Map([...names, ...chatNames].map(({ id, name }) => [id, name]));
  return rows.map(({ id, chainSeq, hash, actorType, action, entityType, entityId, summary, data, createdAt }) => ({
    id,
    seq: chainSeq, // null: ditulis tanpa rantai, yang hanya bisa terjadi bila penjaganya dimatikan.
    hash,
    actor: actorType,
    isApproved: typeof data.approval_id === "string", // Aksi agen yang dikerjakan atas restu pemilik.
    action,
    label: actionLabel(action),
    entityType,
    entityId,
    orderCode: codeOf.get(entityId) ?? null,
    customerName: nameOf.get(entityId) ?? null,
    summary,
    createdAt,
  }));
}
