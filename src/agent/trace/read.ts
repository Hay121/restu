import { z } from "zod";
import type { agentRuns } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import type { ToolCall } from "../llm/client.ts";
import { listSteps, modelSteps, resultOf, type Step } from "../runtime/history.ts";
import { findTool } from "../tools/registry.ts";
import { collectSecrets, maskPrivate } from "./mask.ts";

export type Trace = Awaited<ReturnType<typeof readTrace>>;
type NoteEvent = { kind: "note"; id: string; text: string };
export type ToolEvent = ReturnType<typeof toolEvent>;

// Satu run untuk ditampilkan. Panggilan tool, keputusan kebijakan, dan hasilnya digabung menjadi satu kejadian.
// knownSecrets: alamat dan nomor pelanggan ini, yang juga bisa sampai ke model lewat pesanan lamanya.
export async function readTrace(tx: Tx, run: typeof agentRuns.$inferSelect, knownSecrets: string[]) {
  const steps = await listSteps(tx, run.id);
  const turns = modelSteps(steps);
  const trace = {
    id: run.id,
    goal: run.goal,
    status: run.status,
    plan: run.plan,
    mandateVersion: run.mandateVersion,
    summary: run.resultSummary,
    error: run.error,
    startedAt: run.createdAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    models: [...new Set(turns.map((turn) => turn.payload.model))],
    tokens: turns.reduce((sum, { payload: { usage } }) => sum + usage.inputTokens + usage.outputTokens, 0),
    events: [...steps.flatMap((step) => eventsOf(step, steps)), ...endingOf(run)],
  };
  return maskPrivate(trace, [...knownSecrets, ...collectSecrets(steps.map((step) => step.payload))]);
}

function eventsOf(step: Step, steps: Step[]): (NoteEvent | ToolEvent)[] {
  const note = (text: string): NoteEvent => ({ kind: "note", id: `${step.seq}`, text });
  switch (step.type) {
    case "user_message": // Isi pesannya sudah tampil di ponsel pelanggan. Di Jejak cukup kejadiannya.
      return [note(step.seq === 1 ? "Pesan pelanggan masuk" : "Pesan susulan masuk")];
    case "system":
      return [note(step.payload.summary)];
    case "model":
      return step.payload.toolCalls.map((call) => toolEvent(call, steps));
    default:
      return [];
  }
}

const endingOf = ({ resultSummary }: { resultSummary: string | null }): NoteEvent[] =>
  resultSummary ? [{ kind: "note", id: "hasil", text: `Hasil: ${resultSummary}` }] : [];

function toolEvent(call: ToolCall, steps: Step[]) {
  const tool = findTool(call.name);
  const result = resultOf(steps, call);
  // Panggilan yang dilanjutkan sesudah prosesnya mati diputuskan ulang. Yang berlaku keputusan terakhir.
  const policy = steps.findLast((step) => step.type === "policy" && step.callId === call.id);
  const output = result?.payload.ok ? (result.payload.data as { simulated?: true }) : null;
  const input = tool?.input.safeParse(call.args);
  return {
    kind: "tool" as const,
    id: call.id,
    name: call.name,
    label: tool?.label ?? call.name,
    source: tool?.source ?? null,
    isSimulated: output?.simulated === true,
    sentence: tool && input?.success ? tool.describe(input.data, output) : "Panggilannya tidak bisa dibaca",
    reason: z.object({ reason: z.string() }).safeParse(call.args).data?.reason ?? null,
    decision: policy?.type === "policy" ? policy.payload : null,
    state: !result ? ("running" as const) : result.payload.ok ? ("done" as const) : ("failed" as const),
    problem: result && !result.payload.ok ? result.payload.error : null,
    durationMs: result?.durationMs ?? null,
    // Tampilan teknis.
    args: call.args,
    output: output as unknown,
  };
}
