import { eq } from "drizzle-orm";
import { agentRuns, approvals, conversations, mandates, tenants } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { hasOwnerWritten, readRecipient } from "../../domain/conversations/messages.ts";
import { listUnclaimedMessages } from "../../domain/conversations/queue.ts";
import type { Situation } from "../policy/engine.ts";
import { parseMandate } from "../policy/mandate.ts";
import type { RunContext } from "../tools/tool.ts";
import { knownFigures, listSteps, unpaidOrders, type RunRef } from "./history.ts";
import { unsettledSince } from "./questions.ts";

export type RunState = Awaited<ReturnType<typeof readState>>;

// Dibaca ulang di setiap putaran, jadi Jeda, Ambil Alih, dan perubahan Batas Kuasa langsung berlaku.
export const loadState = ({ tenantId, runId }: RunRef) => withTenant(tenantId, (tx) => readState(tx, runId));

export async function readState(tx: Tx, runId: string) {
  const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, runId));
  if (!run?.conversationId) throw new Error("Run atau percakapannya tidak ditemukan.");
  const { conversationId, startedAt } = run;
  const [conversation] = await tx.select().from(conversations).where(eq(conversations.id, conversationId));
  const [store] = await tx.select().from(tenants);
  const [mandate] = await tx.select().from(mandates);
  if (!conversation || !store || !mandate) throw new Error("Data run tidak lengkap.");
  return {
    run,
    store,
    mandate: parseMandate(mandate.settings),
    mandateVersion: mandate.version,
    conversation,
    steps: await listSteps(tx, runId),
    approvals: await tx.select().from(approvals).where(eq(approvals.runId, runId)),
    // Run peristiwa tidak menjawab chat. Pesan yang datang menunggu run pelanggan sesudahnya.
    unread: run.scope === "customer" ? await listUnclaimedMessages(tx, conversationId) : [],
    stopReason: await readStopReason(tx, { conversationId, startedAt }),
  };
}

export const PAUSED = "toko dijeda pemilik";
export const BLOWN = "sekring putus";
export const TAKEN_OVER = "percakapan diambil alih pemilik";

// Kenapa run ini tidak boleh dilanjutkan, atau null bila boleh. Balasan pemilik di tengah run juga menghentikannya, walau
// percakapannya sudah dikembalikan: model sedang menyusun jawaban tanpa membaca balasan itu.
// Ambil alih diperiksa sebelum Jeda, karena yang belum terjawab di sana menunggu pemilik, bukan agen.
export async function readStopReason(tx: Tx, run: { conversationId: string; startedAt: Date }) {
  const { isPaused, pausedReason, isTakenOver } = await readRecipient(tx, run.conversationId);
  if (isTakenOver || (await hasOwnerWritten(tx, run.conversationId, run.startedAt))) return TAKEN_OVER;
  if (!isPaused) return null;
  return pausedReason ? BLOWN : PAUSED;
}

export const situationOf = ({ run, store, conversation, mandate }: RunState, call: Pick<Situation, "usage" | "isApproved">): Situation => ({
  scope: run.scope,
  agentPaused: store.agentPaused,
  conversationStatus: conversation.status,
  mandate,
  ...call,
});

export const contextOf = ({ run, store, conversation, mandate, steps }: RunState, approvalId: string | null): RunContext => ({
  tenantId: run.tenantId,
  runId: run.id,
  conversationId: conversation.id,
  customerId: conversation.customerId,
  orderId: run.orderId,
  originPostal: store.originPostalCode,
  mandate,
  knownFigures: knownFigures(steps),
  unpaidOrders: unpaidOrders(steps),
  unsettledSince: unsettledSince(steps),
  approvalId,
  now: new Date(),
});
