import { and, desc, eq, gt, inArray, isNull, max, ne, sql } from "drizzle-orm";
import { conversations, customers, messages, orders, payments, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";
import { savePicture, type Picture } from "../files/files.ts";
import { answerMessages } from "./queue.ts";

// Jam basis data, bukan jam server aplikasi. Urutan chat tidak boleh bergantung pada jam yang berbeda-beda.
const dbClock = sql`clock_timestamp()`;

// runId kosong hanya untuk kabar tetap yang dikirim di luar run, misalnya paketnya sudah sampai. approvalId terisi bila
// pesannya dikirim atas restu pemilik.
type AgentMessage = { tenantId: string; conversationId: string; runId: string | null; text: string; actor?: "agent" | "system"; approvalId?: string | null };

// Percakapan yang sedang terbuka dengan pelanggan ini. Dibuat bila belum ada.
export async function openConversation(tx: Tx, { tenantId, customerId }: { tenantId: string; customerId: string }): Promise<string> {
  await tx.insert(conversations).values({ tenantId, customerId, channel: "sim" }).onConflictDoNothing();
  const isOpen = and(eq(conversations.customerId, customerId), eq(conversations.channel, "sim"), ne(conversations.status, "closed"));
  const [conversation] = await tx.select({ id: conversations.id }).from(conversations).where(isOpen);
  if (!conversation) throw new Error("Percakapan tidak ditemukan.");
  return conversation.id;
}

// Menyimpan pesan pelanggan. Mengunci baris percakapan membuat pesan ini pasti terlihat oleh run yang sedang ditutup,
// atau datang sesudahnya dan memulai run baru.
export async function receiveCustomerMessage(tx: Tx, message: { tenantId: string; customerId: string; text: string; picture?: Picture | null }) {
  const { tenantId, customerId, text, picture } = message;
  const conversationId = await openConversation(tx, { tenantId, customerId });
  await tx.update(conversations).set({ lastCustomerMessageAt: dbClock }).where(eq(conversations.id, conversationId));
  const media = picture && { kind: "image" as const, mediaPath: await savePicture(tx, { ...picture, tenantId, conversationId }) };
  const [saved] = await tx
    .insert(messages)
    .values({ tenantId, conversationId, sender: "customer", body: text, ...media, createdAt: dbClock })
    .returning({ id: messages.id });
  await recordAudit(tx, {
    tenantId,
    actorType: "customer",
    actorId: customerId,
    action: "message.received",
    entityType: "conversation",
    entityId: conversationId,
    summary: picture ? "Pesan bergambar dari pelanggan masuk" : "Pesan pelanggan masuk",
  });
  return { conversationId, messageId: saved?.id ?? "" };
}

export async function sendAgentMessage(tx: Tx, message: AgentMessage) {
  const { tenantId, conversationId, runId, actor = "agent", approvalId = null } = message;
  await saveAgentMessage(tx, message);
  await recordAudit(tx, {
    tenantId,
    actorType: actor,
    actorId: runId,
    action: "message.sent",
    entityType: "conversation",
    entityId: conversationId,
    summary: actor === "agent" ? "Restu membalas pelanggan" : "Pesan otomatis dikirim ke pelanggan",
    data: { approval_id: approvalId },
  });
}

// Tanpa catatan audit. Pemanggilnya mencatatnya sendiri di transaksi yang sama, karena pesannya soal hal lain, misalnya pesanan.
export async function saveAgentMessage(tx: Tx, { tenantId, conversationId, runId, text, actor = "agent" }: AgentMessage) {
  await tx.insert(messages).values({ tenantId, conversationId, runId, sender: actor, body: text, createdAt: dbClock });
  if (actor === "agent" && runId) await answerMessages(tx, runId);
}

// Balasan pemilik menjawab semua yang masih ditunggu pelanggan di percakapan itu. Kalimat yang persis sama dengan pesan
// terakhirnya berarti ia menekan lagi karena jawaban servernya tidak sampai, jadi tidak dikirim dua kali.
export async function sendOwnerMessage(tx: Tx, { tenantId, conversationId, text }: Omit<AgentMessage, "runId" | "actor">) {
  const [latest] = await listLatestMessages(tx, conversationId, 1);
  if (latest?.sender === "owner" && latest.body === text) return;
  await tx.insert(messages).values({ tenantId, conversationId, sender: "owner", body: text, createdAt: dbClock });
  await tx
    .update(messages)
    .set({ answeredAt: dbClock })
    .where(and(eq(messages.conversationId, conversationId), eq(messages.sender, "customer"), isNull(messages.answeredAt)));
  await recordAudit(tx, {
    tenantId,
    actorType: "owner",
    action: "message.sent",
    entityType: "conversation",
    entityId: conversationId,
    summary: "Pemilik membalas pelanggan",
  });
}

export async function hasOwnerWritten(tx: Tx, conversationId: string, since: Date) {
  const newer = and(eq(messages.conversationId, conversationId), eq(messages.sender, "owner"), gt(messages.createdAt, since));
  return (await tx.select({ id: messages.id }).from(messages).where(newer).limit(1)).length > 0;
}

// Apakah pelanggan sudah mendengar sesuatu dari run ini, dari agennya atau dari sistem.
export async function hasRunWritten(tx: Tx, runId: string) {
  const isFromRun = and(eq(messages.runId, runId), inArray(messages.sender, ["agent", "system"]));
  return (await tx.select({ id: messages.id }).from(messages).where(isFromRun).limit(1)).length > 0;
}

export async function readRecipient(tx: Tx, conversationId: string) {
  const [recipient] = await tx
    .select({
      isBlocked: customers.isBlocked,
      status: conversations.status,
      lastWroteAt: conversations.lastCustomerMessageAt,
      agentPaused: tenants.agentPaused,
    })
    .from(conversations)
    .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .innerJoin(tenants, eq(tenants.id, conversations.tenantId))
    .where(eq(conversations.id, conversationId));
  if (!recipient) throw new Error("Percakapan tidak ditemukan.");
  const { status, agentPaused: isPaused, ...rest } = recipient;
  return { ...rest, isPaused, isTakenOver: status !== "agent", isServedByAgent: status === "agent" && !isPaused };
}

// Kapan pelanggan terakhir menulis atau membayar. Keduanya berarti ia sedang menunggu kabar dari toko.
export async function readLastActivity(tx: Tx, conversationId: string): Promise<Date | null> {
  const [conversation] = await tx.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!conversation) throw new Error("Percakapan tidak ditemukan.");
  const [paid] = await tx
    .select({ at: max(payments.paidAt) })
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .where(eq(orders.customerId, conversation.customerId));
  const times = [conversation.lastCustomerMessageAt, paid?.at].flatMap((at) => (at ? [at.getTime()] : []));
  return times.length > 0 ? new Date(Math.max(...times)) : null;
}

// Mengunci dan membaca pesan harus dua perintah terpisah. Bila digabung, pesan yang disimpan
// selagi kunci ditunggu tidak ikut terbaca.
export async function lockConversation(tx: Tx, conversationId: string): Promise<boolean> {
  const locked = await tx.select({ id: conversations.id }).from(conversations).where(eq(conversations.id, conversationId)).for("no key update");
  return locked.length > 0;
}

export async function listLatestMessages(tx: Tx, conversationId: string, limit: number) {
  const rows = await tx
    .select({ id: messages.id, sender: messages.sender, body: messages.body, picture: messages.mediaPath, createdAt: messages.createdAt })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit);
  return rows.toReversed();
}
