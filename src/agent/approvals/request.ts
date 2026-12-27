import { eq } from "drizzle-orm";
import { agentRuns, approvals, tenants } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { listLatestMessages, lockConversation } from "../../domain/conversations/messages.ts";
import { reopenMessages } from "../../domain/conversations/queue.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { formatRupiah } from "../../lib/money.ts";
import { addMinutes } from "../../lib/time.ts";
import type { ToolCall } from "../llm/client.ts";
import type { ApprovalRequest } from "../policy/decision.ts";
import { CHAT_LIMIT } from "../prompts/context.ts";
import { sendEventNotice } from "../runtime/finish.ts";
import { appendStep } from "../runtime/history.ts";
import { renewLock, type RunLock } from "../runtime/locks.ts";
import { sendNotice } from "../runtime/notice.ts";
import { unsettledSince } from "../runtime/questions.ts";
import { readStopReason, type RunState } from "../runtime/state.ts";
import type { ToolCard } from "../tools/tool.ts";
import { bandOf, patternKeyOf } from "../trust/limits.ts";
import { isQuestion, sealOf } from "./seal.ts";

const WAITING = "Sebentar ya, Kak. Aku konfirmasi dulu ke pemilik toko.";

type Request = { call: ToolCall; decision: ApprovalRequest; card: ToolCard };

// Menyimpan Kartu Restu, mengabari pelanggan, dan menidurkan run-nya. Semuanya satu transaksi, jadi kartu yang menunggu
// selalu berpasangan dengan run yang menunggu, dan tidak ada proses yang menggantung selama pemilik berpikir.
// false berarti pemilik baru saja menjeda atau mengambil alih, jadi tidak ada yang perlu ditanyakan lagi.
export function requestApproval(lock: RunLock, state: RunState, { call, decision, card }: Request): Promise<boolean> {
  const { run, conversation, mandate, mandateVersion, steps } = state;
  const { tenantId, runId } = lock;
  return withTenant(tenantId, async (tx) => {
    if (conversation) await lockConversation(tx, conversation.id);
    await renewLock(tx, lock);
    // Jeda yang datang bersamaan menunggu transaksi ini selesai, lalu melihat run yang harus ia tutup.
    await tx.select({ id: tenants.id }).from(tenants).for("share");
    if (await readStopReason(tx, run)) return false;

    const { about, quote } = await readBackground(tx, state);
    const request = {
      tenantId,
      runId,
      callId: call.id,
      toolName: call.name,
      args: call.args as Record<string, unknown>,
      card: { ...card, evidence: [...about, ...card.evidence], quote },
      status: "pending" as const,
      finalArgs: null,
    };
    const [saved] = await tx
      .insert(approvals)
      .values({
        ...request,
        ruleId: decision.ruleId,
        policyReason: decision.reason,
        patternKey: decision.over && patternKeyOf(bandOf(decision.over)),
        seal: sealOf(request),
        expiresAt: addMinutes(new Date(), mandate.approval.ttl_minutes),
      })
      .returning({ id: approvals.id });
    await appendStep(tx, lock, { type: "policy", callId: call.id, toolName: call.name, payload: { ...decision, mandateVersion } });
    await recordAudit(tx, {
      tenantId,
      actorType: "agent",
      actorId: runId,
      action: "approval.requested",
      entityType: "approval",
      entityId: saved?.id ?? "",
      summary: `${isQuestion(request) ? "Bertanya" : "Minta izin"}: ${card.title}`,
    });

    if (conversation) {
      await reopenMessages(tx, runId, unsettledSince(steps));
      if (run.scope === "event") await sendEventNotice(tx, { ...run, conversationId: conversation.id });
      else await sendNotice(tx, { tenantId, conversationId: conversation.id, runId, text: WAITING });
    }
    await tx
      .update(agentRuns)
      .set({ status: "waiting_approval", lockToken: null, lockedUntil: null })
      .where(eq(agentRuns.id, runId));
    return true;
  });
}

// Yang ditambahkan sistem ke kartunya: siapa pelanggannya, dan kalimat siapa yang memicunya. Misi dipicu perintah pemilik
// sendiri. Peristiwa tidak dipicu siapa pun, jadi tidak ada yang dikutip.
async function readBackground(tx: Tx, { run, conversation }: RunState): Promise<{ about: string[]; quote: string | null }> {
  if (!conversation) return { about: [], quote: run.goal };
  const { displayName, orderCount, totalSpentIdr } = await findCustomer(tx, conversation.customerId);
  const history = orderCount > 0 ? `${orderCount} pesanan, total belanja ${formatRupiah(totalSpentIdr)}` : "belum pernah memesan";
  const about = [`${displayName}: ${history}`];
  if (run.scope === "event") return { about, quote: null };
  const chat = await listLatestMessages(tx, conversation.id, CHAT_LIMIT);
  return { about, quote: chat.findLast(({ sender }) => sender === "customer")?.body ?? null };
}
