import type { ToolCall } from "../llm/client.ts";
import { findTool } from "../tools/registry.ts";
import type { MessageResult } from "../tools/send-customer-message.ts";
import { modelSteps, resultOf, sinceQuestion, type Step } from "./history.ts";

export const isWrite = (call: ToolCall) => !["read", "meta"].includes(findTool(call.name)?.risk ?? "read");

// Balasan yang menuntaskan pertanyaan terakhir: sesudahnya agen paling jauh hanya memperbarui rencananya. Balasan di
// giliran yang juga masih mencari sesuatu tidak dihitung, karena isinya bisa jadi "soal itu kucek dulu ya".
export function closingReply(steps: Step[]): MessageResult | null {
  const isPlan = ({ name }: ToolCall) => findTool(name)?.risk === "meta";
  const turns = modelSteps(sinceQuestion(steps)).map(({ payload }) => payload.toolCalls.filter((call) => !isPlan(call)));
  const calls = turns.findLast((turn) => turn.length > 0) ?? [];
  const last = calls.at(-1);
  if (last?.name !== "send_customer_message" || !calls.every(isWrite)) return null;
  const result = resultOf(steps, last)?.payload;
  return result?.ok ? (result.data as MessageResult) : null;
}

// Kapan pertanyaan yang belum tuntas mulai dibaca agen. Pertanyaan sebelumnya ikut, bila belum tuntas saat pelanggannya
// menulis lagi. Yang dijawab sebelum saat itu tidak perlu dibuka lagi.
export function unsettledSince(steps: Step[]): Date {
  const questions = steps.flatMap((step, index) => (step.type === "user_message" ? [{ index, since: step.createdAt }] : []));
  const first = questions.findLastIndex(({ index }, order) => order === 0 || closingReply(steps.slice(0, index)) !== null);
  return questions[Math.max(first, 0)]?.since ?? new Date(0);
}
