import { eq } from "drizzle-orm";
import { agentRuns, approvals, conversations, mandates, tenants } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { hasOwnerWritten, readRecipient } from "../../domain/conversations/messages.ts";
import { listUnclaimedMessages } from "../../domain/conversations/queue.ts";
import { listNotes } from "../../domain/notes/owner-notes.ts";
import { env } from "../../lib/env.ts";
import type { Situation } from "../policy/engine.ts";
import { parseMandate } from "../policy/mandate.ts";
import type { RunContext } from "../tools/tool.ts";
import { knownFigures, listSteps, unpaidOrders, type RunRef } from "./history.ts";
import { unsettledSince } from "./questions.ts";

export type RunState = Awaited<ReturnType<typeof readState>>;

// Dibaca ulang di setiap putaran, jadi Jeda, Ambil Alih, dan perubahan Batas Kuasa atau Catatan Pemilik langsung berlaku.
export const loadState = ({ tenantId, runId }: RunRef) => withTenant(tenantId, (tx) => readState(tx, runId));

export async function readState(tx: Tx, runId: string) {
  const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, runId));
  const [store] = await tx.select().from(tenants);
  const [mandate] = await tx.select().from(mandates);
  if (!run || !store || !mandate) throw new Error("Data run tidak lengkap.");
  const conversation = run.conversationId ? await readConversation(tx, run.conversationId) : null; // null untuk misi.
  return {
    run,
    store,
    mandate: parseMandate(mandate.settings),
    mandateVersion: mandate.version,
    ownerNotes: env().FEATURE_TRUST ? await listNotes(tx) : [],
    conversation,
    steps: await listSteps(tx, runId),
    approvals: await tx.select().from(approvals).where(eq(approvals.runId, runId)),
    // Run peristiwa tidak menjawab chat. Pesan yang datang menunggu run pelanggan sesudahnya.
    unread: conversation && run.scope === "customer" ? await listUnclaimedMessages(tx, conversation.id) : [],
    stopReason: await readStopReason(tx, run),
  };
}

async function readConversation(tx: Tx, conversationId: string) {
  const [conversation] = await tx.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!conversation) throw new Error("Percakapan tidak ditemukan.");
  return conversation;
}

export const PAUSED = "toko dijeda pemilik";
export const BLOWN = "sekring putus";
export const TAKEN_OVER = "percakapan diambil alih pemilik";
export const BLOCKED = "pelanggannya diblokir pemilik";
export const CUSTOMER_BACK = "pelanggannya menulis lebih dulu";

// Kenapa run ini tidak boleh dilanjutkan, atau null bila boleh. Balasan pemilik di tengah run juga menghentikannya, walau
// percakapannya sudah dikembalikan: model sedang menyusun jawaban tanpa membaca balasan itu.
// Ambil alih diperiksa sebelum Jeda, karena yang belum terjawab di sana menunggu pemilik, bukan agen.
// Blokir hanya menghentikan run yang menjawab chatnya. Pesanan yang sudah dibayar tetap diurus sampai selesai.
export async function readStopReason(tx: Tx, { conversationId, triggerType, startedAt }: Pick<typeof agentRuns.$inferSelect, "conversationId" | "triggerType" | "startedAt">) {
  if (conversationId) {
    const { isTakenOver, isBlocked, lastWroteAt } = await readRecipient(tx, conversationId);
    if (isTakenOver || (await hasOwnerWritten(tx, conversationId, startedAt))) return TAKEN_OVER;
    if (isBlocked && triggerType === "customer_message") return BLOCKED;
    // Yang menulis sendiri tidak perlu diingatkan lagi, dan pertanyaannya tidak boleh menunggu kartu pengingatnya.
    if (triggerType === "schedule" && lastWroteAt && lastWroteAt > startedAt) return CUSTOMER_BACK;
  }
  const [store] = await tx.select({ isPaused: tenants.agentPaused, blownBecause: tenants.pausedReason }).from(tenants);
  if (!store?.isPaused) return null;
  return store.blownBecause ? BLOWN : PAUSED;
}

export const situationOf = ({ run, store, conversation, mandate }: RunState, call: Pick<Situation, "usage" | "isApproved">): Situation => ({
  scope: run.scope,
  agentPaused: store.agentPaused,
  conversationStatus: conversation?.status ?? "agent",
  mandate,
  ...call,
});

export const contextOf = ({ run, store, conversation, mandate, steps, approvals }: RunState, approvalId: string | null): RunContext => ({
  tenantId: run.tenantId,
  runId: run.id,
  serving: conversation && { conversationId: conversation.id, customerId: conversation.customerId },
  orderId: run.orderId,
  isFollowUp: run.triggerType === "schedule",
  originPostal: store.originPostalCode,
  mandate,
  knownFigures: knownFigures(steps),
  unpaidOrders: unpaidOrders(steps),
  unsettledSince: unsettledSince(steps),
  approvalId,
  approvedCard: approvals.find(({ id }) => id === approvalId)?.card ?? null,
  now: new Date(),
});
