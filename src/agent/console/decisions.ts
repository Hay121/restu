import { and, desc, eq, inArray } from "drizzle-orm";
import { agentRuns, agentSteps, approvals, conversations, customers } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { formatClock, formatWib } from "../../lib/time.ts";
import { askedOf, changeOf, titleOf } from "../approvals/change.ts";
import { listApprovals, type ApprovalView } from "../approvals/read.ts";
import { isQuestion, type Approval } from "../approvals/seal.ts";
import { describeCall } from "../tools/registry.ts";
import type { ToolResult } from "../tools/tool.ts";

const DECISIONS_SHOWN = 50;
const TABS = {
  diputuskan: ["approved", "edited_approved", "rejected"],
  kedaluwarsa: ["expired", "cancelled"],
} as const;

export type HistoryTab = keyof typeof TABS;
// Asal sebuah kartu. Yang dari misi tidak punya percakapan dan pelanggan. Usulan Naik Kepercayaan juga tidak punya run.
type Origin = { runId: string | null; conversationId: string | null; customerId: string | null; customerName: string | null };
export type ConsoleCard = Omit<ApprovalView, keyof Origin> & Origin;
export type Decision = Awaited<ReturnType<typeof listHistory>>[number];

// Kartu yang sama dengan di Panggung Demo, ditambah run dan percakapan asalnya supaya bisa dituju dari kartunya.
export async function listCards(tx: Tx, now = new Date()): Promise<ConsoleCard[]> {
  const cards = await listApprovals(tx, now);
  const origins = await tx
    .select({ id: approvals.id, runId: agentRuns.id, conversationId: agentRuns.conversationId })
    .from(approvals)
    .innerJoin(agentRuns, and(eq(agentRuns.tenantId, approvals.tenantId), eq(agentRuns.id, approvals.runId)))
    .where(inArray(approvals.id, cards.map(({ id }) => id)));
  return cards.map((card) => {
    const origin = origins.find(({ id }) => id === card.id);
    return { ...card, runId: origin?.runId ?? null, conversationId: origin?.conversationId ?? null };
  });
}

// Keputusan yang sudah lewat, terbaru di atas.
export async function listHistory(tx: Tx, tab: HistoryTab) {
  const rows = await tx
    .select({ approval: approvals, runStatus: agentRuns.status, conversationId: agentRuns.conversationId, customerId: customers.id, customerName: customers.displayName })
    .from(approvals)
    .leftJoin(agentRuns, and(eq(agentRuns.tenantId, approvals.tenantId), eq(agentRuns.id, approvals.runId)))
    .leftJoin(conversations, and(eq(conversations.tenantId, agentRuns.tenantId), eq(conversations.id, agentRuns.conversationId)))
    .leftJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .where(inArray(approvals.status, [...TABS[tab]]))
    .orderBy(desc(approvals.decidedAt))
    .limit(DECISIONS_SHOWN);
  const results = await tx
    .select({ runId: agentSteps.runId, callId: agentSteps.callId, payload: agentSteps.payload })
    .from(agentSteps)
    .where(and(inArray(agentSteps.runId, rows.flatMap(({ approval }) => approval.runId ?? [])), eq(agentSteps.type, "tool_result")));

  return rows.flatMap(({ approval, runStatus, ...origin }) => {
    const { id, status, runId, callId, decisionNote, decidedAt } = approval;
    if (status === "pending" || !decidedAt) return [];
    const result = results.find((step) => step.runId === runId && step.callId === callId)?.payload as ToolResult | undefined;
    const isRunOver = runStatus !== null && runStatus !== "queued" && runStatus !== "running" && runStatus !== "waiting_approval";
    return {
      id,
      status,
      runId,
      ...origin,
      title: titleOf(approval),
      isQuestion: isQuestion(approval),
      isProposal: approval.kind === "mandate_change",
      decidedAt: formatWib(decidedAt),
      time: formatClock(decidedAt),
      via: approval.decidedVia,
      asked: askedOf(approval),
      change: changeOf(approval),
      note: decisionNote,
      outcome: outcomeOf(approval, result, isRunOver),
    };
  });
}

// Yang terjadi sesudah disetujui. Kalimatnya harus sama dengan di kartunya (approvals/read.ts), yang hanya membaca lima
// keputusan terakhir.
function outcomeOf(approval: Approval, result: ToolResult | undefined, isRunOver: boolean) {
  const { status, toolName, args, finalArgs } = approval;
  if (status !== "approved" && status !== "edited_approved") return null;
  if (result?.ok) return { isDone: true, text: isQuestion(approval) ? "Restu sudah membaca jawabanmu." : describeCall(toolName, finalArgs ?? args, result.data) };
  if (result?.error.code === "STALE") return { isDone: false, text: "Keadaannya sudah berubah sejak kartu ini dibuat, jadi tidak dikerjakan." };
  if (result) return { isDone: false, text: "Belum berhasil dikerjakan karena ada gangguan." };
  return isRunOver ? { isDone: false, text: "Tidak dikerjakan, karena pekerjaannya berhenti lebih dulu." } : null;
}
