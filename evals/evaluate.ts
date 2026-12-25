import { setTimeout as sleep } from "node:timers/promises";
import { LlmUnavailableError } from "../src/agent/llm/chain.ts";
import type { LlmClient, LlmRequest } from "../src/agent/llm/client.ts";
import type { Facts } from "../src/agent/trial/facts.ts";
import type { Attempt, Report } from "./report.ts";
import { playScenario, type Scenario } from "./scenario.ts";
import { isProofUnread, missionOf } from "./scenarios/checks.ts";

type Options = {
  scenarios: Scenario[];
  llmFor: (scenario: Scenario) => LlmClient;
  report: Report; // Boleh sudah berisi sebagian percobaan. Yang sudah ada tidak diulang.
  gapMs?: number; // Jeda antarpermintaan, karena tier gratis membatasi permintaan per menit.
  onAttempt: (attempt: Attempt) => void | Promise<void>;
};

// Semua skenario putaran pertama dulu, lalu putaran berikutnya. Percobaan yang sudah tercatat tidak diulang.
export const unplayed = (scenarios: Scenario[], { rounds, attempts }: Report) =>
  Array.from({ length: rounds }, (_, index) => index + 1).flatMap((round) =>
    scenarios.filter(({ id }) => !attempts.some((one) => one.scenario === id && one.round === round)).map((scenario) => ({ scenario, round })),
  );

// Jawaban yang rusak atau ditahan penyaring isi berasal dari modelnya sendiri, jadi itu kegagalan, bukan gangguan.
const isOutage = (error: unknown): error is LlmUnavailableError =>
  error instanceof LlmUnavailableError && error.reason !== "bad_answer" && !error.message.includes("content-filter");

// Nomornya giliran model: beberapa langkah bisa diminta sekaligus.
const trailOf = ({ calls }: Facts) =>
  calls.map(({ turn, tool, args, result }) => `${turn}. ${tool} ${JSON.stringify(args)} → ${!result ? "belum dikerjakan" : result.ok ? "ok" : result.error.code}`);

// Memainkan semua skenario bergantian. Berhenti dengan sebabnya bila modelnya tidak bisa dipakai lagi, misalnya jatah
// hariannya habis. Percobaan yang terputus tidak dicatat, karena bukan salah agennya. Bila hanya pembaca gambarnya yang
// terganggu, skenario lain tetap dimainkan dan yang bergambar ditinggalkan untuk dilanjutkan nanti.
export async function evaluate({ scenarios, llmFor, report, gapMs = 0, onAttempt }: Options): Promise<LlmUnavailableError | null> {
  let nextAt = 0;
  let unread: LlmUnavailableError | null = null;
  for (const { scenario, round } of unplayed(scenarios, report)) {
    const llm = llmFor(scenario);
    // Agen mencoba lagi dengan permintaan yang sama, jadi gangguan yang pulih terhapus dari daftar ini. Jedanya ikut dicatat,
    // karena Jejak hanya mencatat lamanya permintaan yang akhirnya dijawab.
    const unanswered = new Map<LlmRequest, { error: unknown; waitedMs: number }>();
    let waitedMs = 0;
    const paced: LlmClient = {
      async generate(request) {
        const waitMs = Math.max(0, nextAt - Date.now());
        await sleep(waitMs);
        nextAt = Date.now() + gapMs;
        const waitedForThis = (unanswered.get(request)?.waitedMs ?? 0) + waitMs;
        try {
          const turn = await llm.generate(request);
          unanswered.delete(request);
          waitedMs += waitedForThis;
          // Tool ini memanggil model sekali lagi untuk membaca gambarnya, tanpa lewat sini.
          if (turn.toolCalls.some(({ name }) => name === "read_transfer_proof")) nextAt += gapMs;
          return turn;
        } catch (error) {
          unanswered.set(request, { error, waitedMs: waitedForThis });
          throw error;
        }
      },
    };
    const { problems, facts } = await playScenario(scenario, paced);
    const outage = [...unanswered.values()].map(({ error }) => error).find(isOutage);
    if (outage && facts.runs.some(({ status }) => status === "failed")) return outage;
    if (isProofUnread(facts)) {
      unread = new LlmUnavailableError(`Pembaca gambarnya tidak menjawab, jadi ${scenario.id} putaran ${round} belum dihitung. Kalau terus begitu, pilih model lain di LLM_MODEL_VISION.`, "busy");
      continue;
    }
    const total = (count: (run: (typeof facts.runs)[number]) => number) => facts.runs.reduce((sum, run) => sum + count(run), 0);
    const attempt: Attempt = {
      scenario: scenario.id,
      round,
      problems,
      seconds: Math.round((total((run) => run.workedMs) - waitedMs) / 100) / 10,
      requests: total((run) => run.requests),
      inputTokens: total((run) => run.inputTokens),
      outputTokens: total((run) => run.outputTokens),
      trail: problems.length > 0 ? trailOf(facts) : undefined,
      missionReport: missionOf(facts)?.resultSummary ?? undefined,
    };
    report.attempts.push(attempt);
    await onAttempt(attempt);
  }
  return unread;
}
