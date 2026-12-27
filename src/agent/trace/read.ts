import { eq } from "drizzle-orm";
import { z } from "zod";
import { approvals, type agentRuns } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listMadeFiles } from "../../domain/files/files.ts";
import { formatClock } from "../../lib/time.ts";
import { changeOf } from "../approvals/change.ts";
import { isQuestion, type Approval } from "../approvals/seal.ts";
import type { ToolCall } from "../llm/client.ts";
import { listSteps, modelSteps, resultOf, type Step } from "../runtime/history.ts";
import { describeCall, findTool, reasonOf } from "../tools/registry.ts";
import { sendCustomerMessage } from "../tools/send-customer-message.ts";
import { collectSecrets, maskPrivate } from "./mask.ts";

type Run = typeof agentRuns.$inferSelect;
export type Trace = Awaited<ReturnType<typeof readTrace>>;
type NoteEvent = { kind: "note"; id: string; text: string };
export type ToolEvent = ReturnType<typeof toolEvent>;

const reply = z.object({ text: z.string() });

// Catatan pertama di Jejak: yang membuat agen mulai bekerja.
const OPENING: Record<Run["triggerType"], string> = {
  customer_message: "Pesan pelanggan masuk",
  owner_mission: "Perintah pemilik masuk",
  payment_event: "Kabar pembayaran masuk",
  shipment_event: "Kabar pengiriman masuk",
  schedule: "Jadwalnya tiba",
};

// Satu run untuk ditampilkan. Panggilan tool, keputusan kebijakan, dan hasilnya digabung menjadi satu kejadian.
// knownSecrets: alamat dan nomor pelanggan ini, yang juga bisa sampai ke model lewat pesanan lamanya.
export async function readTrace(tx: Tx, run: Run, knownSecrets: string[]) {
  const steps = await listSteps(tx, run.id);
  const cards = await tx.select().from(approvals).where(eq(approvals.runId, run.id));
  const turns = modelSteps(steps);
  const trace = {
    id: run.id,
    trigger: run.triggerType,
    goal: run.goal,
    status: run.status,
    plan: run.plan,
    mandateVersion: run.mandateVersion,
    summary: run.resultSummary,
    error: run.error,
    files: await listMadeFiles(tx, [run.id]),
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    models: [...new Set(turns.map((turn) => turn.payload.model))],
    tokens: turns.reduce((sum, { payload: { usage } }) => sum + usage.inputTokens + usage.outputTokens, 0),
    events: [...steps.flatMap((step) => eventsOf(step, steps, cards, run)), ...endingOf(run)],
  };
  return maskPrivate(trace, [...knownSecrets, ...collectSecrets(steps.map((step) => step.payload))]);
}

function eventsOf(step: Step, steps: Step[], cards: Approval[], { triggerType }: Run): (NoteEvent | ToolEvent)[] {
  const note = (text: string): NoteEvent => ({ kind: "note", id: `${step.seq}`, text });
  switch (step.type) {
    case "user_message": // Isi pesannya sudah tampil di ponsel pelanggan. Di Jejak cukup kejadiannya.
      return [note(step.payload.summary ?? (step.seq === 1 ? OPENING[triggerType] : "Pesan susulan masuk"))];
    case "system":
      return [note(step.payload.summary)];
    case "model":
      return step.payload.toolCalls.map((call) => toolEvent(call, step.createdAt, steps, cards.find(({ callId }) => callId === call.id)));
    default:
      return [];
  }
}

const endingOf = ({ resultSummary }: { resultSummary: string | null }): NoteEvent[] =>
  resultSummary ? [{ kind: "note", id: "hasil", text: `Hasil: ${resultSummary}` }] : [];

function toolEvent(call: ToolCall, calledAt: Date, steps: Step[], card: Approval | undefined) {
  const tool = findTool(call.name);
  const result = resultOf(steps, call);
  // Panggilan yang dilanjutkan sesudah prosesnya mati diputuskan ulang. Yang berlaku keputusan terakhir.
  const policy = steps.findLast((step) => step.type === "policy" && step.callId === call.id);
  const output = result?.payload.ok ? (result.payload.data as { simulated?: true }) : null;
  return {
    kind: "tool" as const,
    id: call.id,
    at: calledAt.toISOString(),
    name: call.name,
    label: tool?.label ?? call.name,
    source: tool?.source ?? null,
    isSimulated: output?.simulated === true,
    // Yang dikerjakan adalah isian sesudah diubah pemilik, bukan yang tadinya diminta.
    sentence: describeCall(call.name, card?.finalArgs ?? call.args, output),
    reason: reasonOf(call.args),
    // Isi balasan yang tertahan. Yang terkirim sudah tampil di percakapannya.
    unsent: result?.payload.ok === false && call.name === sendCustomerMessage.name ? (reply.safeParse(call.args).data?.text ?? null) : null,
    decision: policy?.type === "policy" ? policy.payload : null,
    // Kartu Restu untuk panggilan ini. Statusnya hanya dibaca dari sini, bukan dari langkahnya.
    approval: card
      ? { id: card.id, status: card.status, isQuestion: isQuestion(card), time: card.decidedAt && formatClock(card.decidedAt), change: changeOf(card), note: card.decisionNote }
      : null,
    state: !result ? ("running" as const) : result.payload.ok ? ("done" as const) : ("failed" as const),
    problem: result && !result.payload.ok ? result.payload.error : null,
    durationMs: result?.durationMs ?? null,
    // Tampilan teknis.
    args: call.args,
    output: output as unknown,
  };
}
