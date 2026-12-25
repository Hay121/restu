import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { auditLog, conversations, customers, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { ORDER_MESSAGED } from "../orders/contacts.ts";

const SHOWN = 8;
// Selesainya sebuah run sudah terlihat dari balasan atau pesanan yang dihasilkannya.
const SKIPPED = ["run.completed"];

export type Activity = Awaited<ReturnType<typeof listActivity>>[number];

// Yang terakhir terjadi di toko, dibaca dari audit. Barisnya hanya menyimpan id, jadi nama dan kodenya dicari di sini.
export async function listActivity(tx: Tx) {
  const latest = await tx.select().from(auditLog).where(notInArray(auditLog.action, SKIPPED)).orderBy(desc(auditLog.id)).limit(SHOWN * 2);
  // Pesan yang dimulai toko dicatat dua kali: sebagai pesan, lalu sebagai kabar soal pesanannya yang menyebut restunya. Cukup
  // yang kedua, jadi dari yang dibaca paling banyak separuhnya terbuang.
  const messagedBy = new Set(latest.filter(({ action }) => action === ORDER_MESSAGED).map(({ actorId }) => actorId));
  const rows = latest.filter(({ action, actorId }) => !(action === "message.sent" && messagedBy.has(actorId))).slice(0, SHOWN);
  const idsOf = (type: string) => rows.filter(({ entityType }) => entityType === type).map(({ entityId }) => entityId);
  const codes = await tx.select({ id: orders.id, code: orders.code }).from(orders).where(inArray(orders.id, idsOf("order")));
  const names = await tx
    .select({ id: conversations.id, name: customers.displayName })
    .from(conversations)
    .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .where(inArray(conversations.id, idsOf("conversation")));
  return rows.map(({ id, actorType, action, entityType, entityId, summary, data, createdAt }) => ({
    id,
    actor: actorType,
    isApproved: typeof data.approval_id === "string", // Aksi agen yang dikerjakan atas restu pemilik.
    action,
    entityType,
    entityId,
    orderCode: codes.find((order) => order.id === entityId)?.code ?? null,
    customerName: names.find((conversation) => conversation.id === entityId)?.name ?? null,
    summary,
    createdAt,
  }));
}
