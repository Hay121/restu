import { and, asc, desc, eq, inArray, ne, type SQL } from "drizzle-orm";
import { agentRuns, agentSteps, approvals, conversations, customers, type BulkMessage } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listUnclaimedMessages } from "../../domain/conversations/queue.ts";
import { env } from "../../lib/env.ts";
import { formatField } from "../../lib/money.ts";
import { formatClock } from "../../lib/time.ts";
import { describeCall, reasonOf } from "../tools/registry.ts";
import type { ToolResult } from "../tools/tool.ts";
import { isQuestion, type Approval } from "./seal.ts";

const DECIDED_SHOWN = 5;
const MINUTE_MS = 60_000;

export type ApprovalView = Awaited<ReturnType<typeof listApprovals>>[number];

// Kartu untuk layar pemilik: semua yang menunggu, dari yang paling cepat habis waktunya, lalu yang terakhir diputuskan.
export async function listApprovals(tx: Tx, now = new Date()) {
  const pending = await readCards(tx, eq(approvals.status, "pending"), asc(approvals.expiresAt));
  const decided = await readCards(tx, ne(approvals.status, "pending"), desc(approvals.decidedAt)).limit(DECIDED_SHOWN);
  const results = await readResults(tx, decided.map(({ approval }) => approval));
  return Promise.all(
    [...pending, ...decided].map(async ({ approval, conversationId, isRunOver, ...customer }) => ({
      id: approval.id,
      status: approval.status,
      ...customer,
      card: approval.card,
      isQuestion: isQuestion(approval),
      isProposal: approval.kind === "mandate_change",
      canSaveNote: env().FEATURE_TRUST,
      reason: reasonOf(approval.args),
      ruleId: approval.ruleId,
      policyReason: approval.policyReason,
      // Dihitung di server, supaya jam peramban yang salah tidak mengubah sisa waktunya.
      minutesLeft: Math.max(0, Math.ceil((approval.expiresAt.getTime() - now.getTime()) / MINUTE_MS)),
      minutesGiven: Math.round((approval.expiresAt.getTime() - approval.createdAt.getTime()) / MINUTE_MS),
      newMessages: conversationId && approval.status === "pending" ? (await listUnclaimedMessages(tx, conversationId)).map(({ body }) => body) : [],
      decidedAt: approval.decidedAt && formatClock(approval.decidedAt),
      change: changeOf(approval),
      note: approval.decisionNote,
      outcome: outcomeOf(approval, results.get(approval.id), isRunOver),
    })),
  );
}

// Isian yang diubah pemilik, misalnya "15%", atau jawabannya. null bila disetujui apa adanya.
export function changeOf({ card: { form }, finalArgs }: Pick<Approval, "card" | "finalArgs">): string | null {
  if (!form || !finalArgs) return null;
  if (form.field !== "messages") return formatField(form.field, finalArgs[form.field]);
  const kept = finalArgs.messages as BulkMessage[];
  const isRewritten = kept.some(({ order_code: code, text }) => form.value.find((asked) => asked.order_code === code)?.text !== text);
  const amount = kept.length < form.value.length ? `hanya ${kept.length} dari ${form.value.length} pesan` : `${kept.length} pesan`;
  return isRewritten ? `${amount}, dengan kalimat yang kamu sunting` : amount;
}

// Kartu dari misi tidak punya percakapan dan pelanggan. Usulan Naik Kepercayaan juga tidak punya run.
const readCards = (tx: Tx, condition: SQL, order: SQL) =>
  tx
    .select({
      approval: approvals,
      conversationId: conversations.id,
      customerId: customers.id,
      customerName: customers.displayName,
      isRunOver: inArray(agentRuns.status, ["completed", "failed", "cancelled"]).mapWith(Boolean),
    })
    .from(approvals)
    .leftJoin(agentRuns, and(eq(agentRuns.tenantId, approvals.tenantId), eq(agentRuns.id, approvals.runId)))
    .leftJoin(conversations, and(eq(conversations.tenantId, agentRuns.tenantId), eq(conversations.id, agentRuns.conversationId)))
    .leftJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .where(condition)
    .orderBy(order)
    .$dynamic();

// Hasil aksinya tidak disimpan di kartu, tetapi di langkah run-nya, pada panggilan yang sama.
async function readResults(tx: Tx, cards: Approval[]) {
  const steps = await tx
    .select({ runId: agentSteps.runId, callId: agentSteps.callId, payload: agentSteps.payload })
    .from(agentSteps)
    .where(and(inArray(agentSteps.runId, cards.flatMap(({ runId }) => runId ?? [])), eq(agentSteps.type, "tool_result")));
  const resultOf = (card: Approval) => steps.find(({ runId, callId }) => runId === card.runId && callId === card.callId)?.payload;
  return new Map(cards.map((card) => [card.id, resultOf(card) as ToolResult | undefined]));
}

// Yang terjadi sesudah disetujui. null berarti tidak disetujui, atau agennya masih mengerjakannya.
function outcomeOf(approval: Approval, result: ToolResult | undefined, isRunOver: boolean) {
  const { status, toolName, args, finalArgs } = approval;
  if (status !== "approved" && status !== "edited_approved") return null;
  if (result?.ok) return { isDone: true, text: isQuestion(approval) ? "Restu sudah membaca jawabanmu." : describeCall(toolName, finalArgs ?? args, result.data) };
  if (result?.error.code === "STALE") return { isDone: false, text: "Keadaannya sudah berubah sejak kartu ini dibuat, jadi tidak dikerjakan." };
  if (result) return { isDone: false, text: "Belum berhasil dikerjakan karena ada gangguan." };
  return isRunOver ? { isDone: false, text: "Tidak dikerjakan, karena pekerjaannya berhenti lebih dulu." } : null;
}
