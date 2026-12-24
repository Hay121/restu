import { eq } from "drizzle-orm";
import { agentRuns, approvals, tenants } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { listLatestMessages, lockConversation, readRecipient, sendAgentMessage } from "../../domain/conversations/messages.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { formatRupiah } from "../../lib/money.ts";
import { addMinutes } from "../../lib/time.ts";
import type { ToolCall } from "../llm/client.ts";
import type { ApprovalRequest } from "../policy/decision.ts";
import { CHAT_LIMIT } from "../prompts/context.ts";
import { appendStep } from "../runtime/history.ts";
import { renewLock, type RunLock } from "../runtime/locks.ts";
import type { RunState } from "../runtime/state.ts";
import type { ToolCard } from "../tools/tool.ts";
import { sealOf } from "./seal.ts";

const WAITING = "Sebentar ya, Kak. Aku konfirmasi dulu ke pemilik toko.";

type Request = { call: ToolCall; decision: ApprovalRequest; card: ToolCard };

// Menyimpan Kartu Restu, mengabari pelanggan, dan menidurkan run-nya. Semuanya satu transaksi, jadi kartu yang menunggu
// selalu berpasangan dengan run yang menunggu, dan tidak ada proses yang menggantung selama pemilik berpikir.
// false berarti pemilik baru saja menjeda atau mengambil alih, jadi tidak ada yang perlu ditanyakan lagi.
export function requestApproval(lock: RunLock, { conversation, mandate }: RunState, { call, decision, card }: Request): Promise<boolean> {
  const { tenantId, runId } = lock;
  return withTenant(tenantId, async (tx) => {
    await lockConversation(tx, conversation.id);
    await renewLock(tx, lock);
    // Jeda yang datang bersamaan menunggu transaksi ini selesai, lalu melihat run yang harus ia tutup.
    await tx.select({ id: tenants.id }).from(tenants).for("share");
    const { isBlocked, isServedByAgent } = await readRecipient(tx, conversation.id);
    if (!isServedByAgent) return false;

    const customer = await findCustomer(tx, conversation.customerId);
    const chat = await listLatestMessages(tx, conversation.id, CHAT_LIMIT);
    const history = customer.orderCount > 0 ? `${customer.orderCount} pesanan, total belanja ${formatRupiah(customer.totalSpentIdr)}` : "belum pernah memesan";
    const request = {
      tenantId,
      runId,
      callId: call.id,
      toolName: call.name,
      args: call.args as Record<string, unknown>,
      card: {
        ...card,
        evidence: [`${customer.displayName}: ${history}`, ...card.evidence],
        quote: chat.findLast(({ sender }) => sender === "customer")?.body ?? null,
      },
      status: "pending" as const,
      finalArgs: null,
    };
    const [saved] = await tx
      .insert(approvals)
      .values({
        ...request,
        ruleId: decision.ruleId,
        policyReason: decision.reason,
        seal: sealOf(request),
        expiresAt: addMinutes(new Date(), mandate.approval.ttl_minutes),
      })
      .returning({ id: approvals.id });
    await appendStep(tx, lock, { type: "policy", callId: call.id, toolName: call.name, payload: decision });
    await recordAudit(tx, {
      tenantId,
      actorType: "agent",
      actorId: runId,
      action: "approval.requested",
      entityType: "approval",
      entityId: saved?.id ?? "",
      summary: `Minta restu: ${card.title}`,
    });

    // Pada tingkat Pantau tidak ada satu pesan pun yang keluar tanpa restu. Kartu yang beruntun cukup sekali dikabarkan.
    const isAlreadyTold = chat.at(-1)?.body === WAITING;
    if (mandate.autonomy_level !== "pantau" && !isBlocked && !isAlreadyTold) {
      await sendAgentMessage(tx, { tenantId, conversationId: conversation.id, runId, text: WAITING, actor: "system" });
    }
    await tx
      .update(agentRuns)
      .set({ status: "waiting_approval", lockToken: null, lockedUntil: null })
      .where(eq(agentRuns.id, runId));
    return true;
  });
}
