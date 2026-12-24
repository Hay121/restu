import { eq } from "drizzle-orm";
import { agentRuns, approvals, conversations, mandates, tenants } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { listUnclaimedMessages } from "../../domain/conversations/messages.ts";
import type { Situation } from "../policy/engine.ts";
import { parseMandate } from "../policy/mandate.ts";
import type { RunContext } from "../tools/tool.ts";
import { knownAmounts, listSteps, unpaidOrders, type RunRef } from "./history.ts";

export type RunState = Awaited<ReturnType<typeof loadState>>;

// Dibaca ulang di setiap putaran, jadi Jeda, Ambil Alih, dan perubahan Batas Kuasa langsung berlaku.
export function loadState({ tenantId, runId }: RunRef) {
  return withTenant(tenantId, async (tx) => {
    const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, runId));
    if (!run?.conversationId) throw new Error("Run atau percakapannya tidak ditemukan.");
    const [conversation] = await tx.select().from(conversations).where(eq(conversations.id, run.conversationId));
    const [store] = await tx.select().from(tenants);
    const [mandate] = await tx.select().from(mandates);
    if (!conversation || !store || !mandate) throw new Error("Data run tidak lengkap.");
    return {
      run,
      store,
      mandate: parseMandate(mandate.settings),
      conversation,
      steps: await listSteps(tx, runId),
      approvals: await tx.select().from(approvals).where(eq(approvals.runId, runId)),
      unread: await listUnclaimedMessages(tx, conversation.id),
    };
  });
}

export const isStopped = ({ store, conversation }: RunState) => store.agentPaused || conversation.status !== "agent";

export const situationOf = ({ run, store, conversation, mandate }: RunState): Situation => ({
  scope: run.scope,
  agentPaused: store.agentPaused,
  conversationStatus: conversation.status,
  autonomyLevel: mandate.autonomy_level,
});

export const contextOf = ({ run, store, conversation, mandate, steps }: RunState): RunContext => ({
  tenantId: run.tenantId,
  runId: run.id,
  conversationId: conversation.id,
  customerId: conversation.customerId,
  originPostal: store.originPostalCode,
  mandate,
  knownAmounts: knownAmounts(steps),
  unpaidOrders: unpaidOrders(steps),
  now: new Date(),
});
