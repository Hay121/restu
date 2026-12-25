import { canonical } from "../approvals/seal.ts";
import type { ToolCall } from "../llm/client.ts";
import type { RunScope } from "../policy/engine.ts";
import { modelSteps, resultOf, sinceQuestion, type Step } from "./history.ts";

const MAX_TURNS: Record<RunScope, number> = { customer: 16, event: 16, mission: 30 }; // PRD §5.1.
const SAME_TURNS = 3;
const MAX_WRONG_TURNS = 2;

// Alasan run harus dihentikan, atau null bila masih boleh lanjut. Semua batas dimulai lagi tiap pelanggan bertanya:
// satu run bisa menjawab banyak pertanyaan. Yang dihitung giliran, karena model baru melihat hasil panggilannya
// di giliran berikutnya.
export function overBudget(steps: Step[], scope: RunScope): string | null {
  const turns = modelSteps(sinceQuestion(steps)).map((turn) => turn.payload.toolCalls);
  if (turns.length >= MAX_TURNS[scope]) return `sudah ${MAX_TURNS[scope]} giliran dan belum selesai`;

  const lastTurns = turns.slice(-SAME_TURNS).map((calls) => calls.map(fingerprint).join());
  if (lastTurns.length === SAME_TURNS && new Set(lastTurns).size === 1) {
    return `langkah yang sama diulang ${SAME_TURNS} kali berturut-turut`;
  }

  const wrongTurns: Record<string, number> = {};
  for (const calls of turns) {
    const wrongTools = new Set(calls.filter((call) => hasInvalidArgs(steps, call)).map(({ name }) => name));
    for (const name of wrongTools) wrongTurns[name] = (wrongTurns[name] ?? 0) + 1;
  }
  return Object.values(wrongTurns).some((count) => count > MAX_WRONG_TURNS) ? "argumen tool terus-menerus salah" : null;
}

function hasInvalidArgs(steps: Step[], call: ToolCall): boolean {
  const result = resultOf(steps, call)?.payload;
  return result?.ok === false && result.error.code === "INVALID_ARGS";
}

// Alasan (reason) boleh ditulis berbeda, tetapi langkahnya tetap langkah yang sama.
export function fingerprint({ name, args }: Pick<ToolCall, "name" | "args">): string {
  return canonical([name, typeof args === "object" ? { ...args, reason: undefined } : args]);
}
