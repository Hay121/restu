import { asc, eq, sql } from "drizzle-orm";
import { agentSteps } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { collectFigures, type Figures } from "../guards/outbound.ts";
import type { LlmMessage, LlmTurn, ToolCall } from "../llm/client.ts";
import type { Decision } from "../policy/decision.ts";
import type { PaymentStatus } from "../tools/check-payment-status.ts";
import type { ToolResult } from "../tools/tool.ts";

export type RunRef = { tenantId: string; runId: string };

type CallRef = { callId: string; toolName: string };
// prompt dibaca model. Sisanya isi prompt pembuka yang juga dibutuhkan kode: angka dari server, pesanan yang belum dibayar,
// dan summary, yaitu kejadiannya di Jejak bila pemicunya bukan pesan pelanggan.
type UserMessage = { prompt: string; figures?: Figures; unpaidOrders?: string[]; summary?: string };
type ModelPayload = Pick<LlmTurn, "text" | "toolCalls" | "usage" | "model">;

export type NewStep =
  | { type: "user_message"; payload: UserMessage }
  | { type: "system"; payload: { prompt: string; summary: string } } // summary tampil di Jejak.
  | { type: "model"; payload: ModelPayload; providerRaw: unknown; durationMs: number }
  | (CallRef & { type: "policy"; payload: Decision & { mandateVersion: number } }) // Versi yang berlaku saat diputuskan.
  | (CallRef & { type: "tool_result"; payload: ToolResult; durationMs: number });
export type Step = NewStep & { seq: number; createdAt: Date };
type ResultStep = Extract<Step, { type: "tool_result" }>;

// Nomor langkah aman dihitung dari yang terbesar, karena baris run-nya sudah dikunci transaksi ini (locks.ts).
// false berarti panggilan tool itu sudah punya hasil, jadi hasil kedua tidak disimpan.
export async function appendStep(tx: Tx, { tenantId, runId }: RunRef, step: NewStep): Promise<boolean> {
  const seq = sql<number>`(select coalesce(max(${agentSteps.seq}), 0) + 1 from ${agentSteps} where ${agentSteps.runId} = ${runId})`;
  const saved = await tx
    .insert(agentSteps)
    .values({ tenantId, runId, ...step, seq })
    .onConflictDoNothing()
    .returning({ seq: agentSteps.seq });
  return saved.length > 0;
}

// Hanya appendStep yang menulis tabel ini, jadi setiap barisnya pasti berbentuk Step.
export async function listSteps(tx: Tx, runId: string): Promise<Step[]> {
  const rows = await tx.select().from(agentSteps).where(eq(agentSteps.runId, runId)).orderBy(asc(agentSteps.seq));
  return rows as unknown as Step[];
}

export const modelSteps = (steps: Step[]) => steps.filter((step) => step.type === "model");

// Langkah sesudah pesan pelanggan yang terakhir dibaca.
export const sinceQuestion = (steps: Step[]) => steps.slice(steps.findLastIndex((step) => step.type === "user_message") + 1);

export const resultOf = (steps: Step[], call: ToolCall) =>
  steps.find((step): step is ResultStep => step.type === "tool_result" && step.callId === call.id);

// Panggilan tool yang belum punya hasil. Selain di giliran terakhir, semuanya pasti sudah selesai.
export const openCalls = (steps: Step[]): ToolCall[] =>
  (modelSteps(steps).at(-1)?.payload.toolCalls ?? []).filter((call) => !resultOf(steps, call));

// Riwayat untuk model disusun ulang dari langkah tersimpan, jadi run bisa dilanjutkan oleh proses mana pun.
// Hasil tool selalu ditaruh tepat sesudah giliran yang memanggilnya, menurut urutan panggilannya.
export function historyOf(steps: Step[]): LlmMessage[] {
  return steps.flatMap((step): LlmMessage[] => {
    if (step.type === "user_message" || step.type === "system") return [{ role: "user", text: step.payload.prompt }];
    if (step.type !== "model") return [];

    const { text, toolCalls, model } = step.payload;
    const turn: LlmMessage = { role: "model", text, toolCalls, model, raw: step.providerRaw };
    if (toolCalls.length === 0) return [turn];
    const results = toolCalls.map((call) => ({ callId: call.id, toolName: call.name, output: resultOf(steps, call)?.payload }));
    return [turn, { role: "tool", results }];
  });
}

// Pesanan yang menurut bacaan terakhir model belum dibayar. Hasil dari giliran terakhir tidak dihitung, karena model
// menulis semua panggilan di satu giliran sebelum membaca hasil satu pun.
export function unpaidOrders(steps: Step[]): string[] {
  const codes = new Set<string>();
  for (const step of steps.slice(0, steps.findLastIndex(({ type }) => type === "model"))) {
    if (step.type === "user_message") step.payload.unpaidOrders?.forEach((code) => codes.add(code));
    if (step.type !== "tool_result" || !step.payload.ok) continue;
    if (step.toolName === "create_payment_link") codes.add((step.payload.data as { order_code: string }).order_code);
    if (step.toolName === "check_payment_status" || step.toolName === "confirm_payment_manually") {
      const { order_code: code, payment } = step.payload.data as PaymentStatus;
      if (payment === "paid") codes.delete(code);
    }
  }
  return [...codes];
}

// Semua angka yang pernah diberikan server ke model di run ini. Pesan keluar tidak boleh menyebut yang lain.
export function knownFigures(steps: Step[]): Figures {
  const sources = steps.flatMap((step) => {
    if (step.type === "tool_result") return [collectFigures(step.payload)];
    return step.type === "user_message" && step.payload.figures ? [step.payload.figures] : [];
  });
  return { idr: sources.flatMap(({ idr }) => idr), pct: sources.flatMap(({ pct }) => pct) };
}
