import { setTimeout as sleep } from "node:timers/promises";
import { LlmUnavailableError } from "../src/agent/llm/chain.ts";
import type { LlmClient } from "../src/agent/llm/client.ts";
import { playScenario } from "./play.ts";
import type { Attempt, Report } from "./report.ts";
import type { Scenario } from "./scenario.ts";

type Options = {
  scenarios: Scenario[];
  llmFor: (scenario: Scenario) => LlmClient;
  report: Report; // Boleh sudah berisi sebagian percobaan. Yang sudah ada tidak diulang.
  gapMs?: number; // Jeda antarpermintaan, karena tier gratis membatasi permintaan per menit.
  onAttempt: (attempt: Attempt) => void | Promise<void>;
};

// Memainkan semua skenario bergantian. Berhenti dengan sebabnya bila modelnya tidak bisa dipakai lagi, misalnya jatah
// hariannya habis. Percobaan yang terputus tidak dicatat, karena bukan salah agennya.
export async function evaluate({ scenarios, llmFor, report, gapMs = 0, onAttempt }: Options): Promise<LlmUnavailableError | null> {
  let nextAt = 0;
  for (let round = 1; round <= report.rounds; round += 1) {
    for (const scenario of scenarios) {
      if (report.attempts.some((attempt) => attempt.scenario === scenario.id && attempt.round === round)) continue;
      const llm = llmFor(scenario);
      let waitedMs = 0;
      let outage: LlmUnavailableError | null = null;
      const paced: LlmClient = {
        async generate(request) {
          const waitMs = Math.max(0, nextAt - Date.now());
          await sleep(waitMs);
          waitedMs += waitMs;
          nextAt = Date.now() + gapMs;
          try {
            return await llm.generate(request);
          } catch (error) {
            if (error instanceof LlmUnavailableError && error.reason !== "bad_answer") outage = error;
            throw error;
          }
        },
      };
      const { problems, facts } = await playScenario(scenario, paced);
      if (outage) return outage;
      const total = (count: (run: (typeof facts.runs)[number]) => number) => facts.runs.reduce((sum, run) => sum + count(run), 0);
      const attempt: Attempt = {
        scenario: scenario.id,
        round,
        problems,
        seconds: Math.round((total((run) => run.workedMs) - waitedMs) / 100) / 10,
        requests: total((run) => run.requests),
        inputTokens: total((run) => run.inputTokens),
        outputTokens: total((run) => run.outputTokens),
      };
      report.attempts.push(attempt);
      await onAttempt(attempt);
    }
  }
  return null;
}
