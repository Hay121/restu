import { and, asc, count, desc, eq, gte, isNull, ne } from "drizzle-orm";
import { agentRuns, auditLog, messages, refunds, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { addHours, startOfDay } from "../../lib/time.ts";
import { ORDER_MESSAGED } from "../orders/contacts.ts";

// Pemakaian yang dibatasi sekring. Yang disetujui pemilik lewat Kartu Restu tidak dihitung, karena sudah ditimbang orang.
// Dua percakapan yang dikerjakan bersamaan bisa sama-sama belum melihat aksi yang lain, jadi batasnya bisa terlampaui
// satu aksi. Untuk pengaman seperti ini cukup; yang tidak boleh meleset sama sekali dijaga invarian.

// Percakapan yang paling banyak dikirimi pesan dalam satu jam terakhir, atau satu percakapan saja bila disebut.
export async function countMessages(tx: Tx, now: Date, conversationId?: string): Promise<number> {
  const isCounted = and(
    eq(messages.sender, "agent"),
    gte(messages.createdAt, await countedFrom(tx, addHours(now, -1))),
    conversationId ? eq(messages.conversationId, conversationId) : undefined,
  );
  const [busiest] = await tx
    .select({ total: count() })
    .from(messages)
    .where(isCounted)
    .groupBy(messages.conversationId)
    .orderBy(desc(count()))
    .limit(1);
  return busiest?.total ?? 0;
}

// Diskon yang diganti menimpa yang lama, jadi untuk tiap pesanan hanya catatan terakhirnya yang dihitung.
export async function sumDiscounts(tx: Tx, now: Date, exceptOrderId?: string): Promise<number> {
  const given = await tx
    .select({ orderId: auditLog.entityId, data: auditLog.data })
    .from(auditLog)
    .where(and(eq(auditLog.action, "order.discounted"), gte(auditLog.createdAt, await countedFrom(tx, startOfDay(now)))))
    .orderBy(asc(auditLog.id));
  const latest = new Map(given.map(({ orderId, data }) => [orderId, data]));
  if (exceptOrderId) latest.delete(exceptOrderId);
  return [...latest.values()].reduce((total, data) => total + (data.approval_id ? 0 : Number(data.discount_idr)), 0);
}

export const countRefunds = async (tx: Tx, now: Date): Promise<number> =>
  tx.$count(refunds, and(isNull(refunds.approvalId), gte(refunds.createdAt, await countedFrom(tx, startOfDay(now)))));

// Pesan massal selalu disetujui pemilik dulu, jadi di sini yang disetujui justru yang dihitung.
export const countBulkMessages = async (tx: Tx, now: Date): Promise<number> =>
  tx.$count(auditLog, and(eq(auditLog.action, ORDER_MESSAGED), gte(auditLog.createdAt, await countedFrom(tx, startOfDay(now)))));

// Peristiwa yang masih antre belum memakai jatah.
export const countRuns = async (tx: Tx, now: Date): Promise<number> =>
  tx.$count(agentRuns, and(ne(agentRuns.status, "queued"), gte(agentRuns.startedAt, await countedFrom(tx, startOfDay(now)))));

// Sesudah sekring putus, hitungannya mulai lagi dari saat pemilik menyalakan agen.
async function countedFrom(tx: Tx, start: Date): Promise<Date> {
  const [store] = await tx.select({ resumedAt: tenants.resumedAt }).from(tenants);
  return store?.resumedAt && store.resumedAt > start ? store.resumedAt : start;
}
