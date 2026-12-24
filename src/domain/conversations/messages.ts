import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { conversations, customers, messages, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";

// Jam basis data, bukan jam server aplikasi. Urutan chat tidak boleh bergantung pada jam yang berbeda-beda.
const dbClock = sql`clock_timestamp()`;

type AgentMessage = { tenantId: string; conversationId: string; runId: string; text: string; actor?: "agent" | "system" };

// Menyimpan pesan pelanggan, dan membuka percakapannya bila belum ada. Mengunci baris percakapan membuat
// pesan ini pasti terlihat oleh run yang sedang ditutup, atau datang sesudahnya dan memulai run baru.
export async function receiveCustomerMessage(tx: Tx, message: { tenantId: string; customerId: string; text: string }) {
  const { tenantId, customerId, text } = message;
  await tx.insert(conversations).values({ tenantId, customerId, channel: "sim" }).onConflictDoNothing();
  const [conversation] = await tx
    .update(conversations)
    .set({ lastCustomerMessageAt: dbClock })
    .where(
      and(eq(conversations.customerId, customerId), eq(conversations.channel, "sim"), ne(conversations.status, "closed")),
    )
    .returning({ id: conversations.id });
  if (!conversation) throw new Error("Percakapan tidak ditemukan.");

  const conversationId = conversation.id;
  const [saved] = await tx
    .insert(messages)
    .values({ tenantId, conversationId, sender: "customer", body: text, createdAt: dbClock })
    .returning({ id: messages.id });
  await recordAudit(tx, {
    tenantId,
    actorType: "customer",
    actorId: customerId,
    action: "message.received",
    entityType: "conversation",
    entityId: conversationId,
    summary: "Pesan pelanggan masuk",
  });
  return { conversationId, messageId: saved?.id ?? "" };
}

export async function sendAgentMessage(tx: Tx, { tenantId, conversationId, runId, text, actor = "agent" }: AgentMessage) {
  await tx.insert(messages).values({ tenantId, conversationId, runId, sender: actor, body: text, createdAt: dbClock });
  await recordAudit(tx, {
    tenantId,
    actorType: actor,
    actorId: runId,
    action: "message.sent",
    entityType: "conversation",
    entityId: conversationId,
    summary: actor === "agent" ? "Agen membalas pelanggan" : "Pesan templat dikirim ke pelanggan",
  });
}

export async function readRecipient(tx: Tx, conversationId: string) {
  const [recipient] = await tx
    .select({
      isBlocked: customers.isBlocked,
      lastMessageAt: conversations.lastCustomerMessageAt,
      status: conversations.status,
      agentPaused: tenants.agentPaused,
    })
    .from(conversations)
    .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .innerJoin(tenants, eq(tenants.id, conversations.tenantId))
    .where(eq(conversations.id, conversationId));
  if (!recipient) throw new Error("Percakapan tidak ditemukan.");
  const { status, agentPaused, ...rest } = recipient;
  return { ...rest, isServedByAgent: status === "agent" && !agentPaused };
}

// Mengunci dan membaca pesan harus dua perintah terpisah. Bila digabung, pesan yang disimpan
// selagi kunci ditunggu tidak ikut terbaca.
export async function lockConversation(tx: Tx, conversationId: string) {
  await tx.select({ id: conversations.id }).from(conversations).where(eq(conversations.id, conversationId)).for("no key update");
}

// Pesan pelanggan yang belum diambil run mana pun, dari yang paling lama.
export function listUnclaimedMessages(tx: Tx, conversationId: string) {
  return tx
    .select({ id: messages.id, body: messages.body, createdAt: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), eq(messages.sender, "customer"), isNull(messages.runId)))
    .orderBy(asc(messages.createdAt), asc(messages.id));
}

export async function claimMessages(tx: Tx, runId: string, claimed: { id: string }[]) {
  await tx
    .update(messages)
    .set({ runId })
    .where(and(inArray(messages.id, claimed.map((message) => message.id)), isNull(messages.runId)));
}

export async function listLatestMessages(tx: Tx, conversationId: string, limit: number) {
  const rows = await tx
    .select({ id: messages.id, sender: messages.sender, body: messages.body, createdAt: messages.createdAt })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit);
  return rows.toReversed();
}
