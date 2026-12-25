import { afterAll, expect, it, vi } from "vitest";
import { LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import { evaluate } from "../../evals/evaluate";
import { recordReport, type Attempt, type Report } from "../../evals/report";
import { SCENARIOS } from "../../evals/scenarios/index";
import { goodAgentFor } from "./agen-contoh";
import { owner } from "./helpers";

const MODEL = "gemini-uji-evaluasi";
const newReport = (rounds = 1): Report => ({ model: MODEL, startedAt: new Date().toISOString(), rounds, attempts: [] });
const pick = (...ids: string[]) => SCENARIOS.filter(({ id }) => ids.includes(id));
const failingWith = (reason: "out_of_quota" | "bad_answer"): LlmClient => ({ generate: () => Promise.reject(new LlmUnavailableError(reason, reason)) });

afterAll(() => owner`delete from eval_results where model = ${MODEL}`);

it("memainkan tiap skenario di tiap putaran, dan mencatat pemakaiannya", async () => {
  const report = newReport(2);
  const saved: Attempt[] = [];
  const outage = await evaluate({ scenarios: pick("C-06", "D-07"), report, llmFor: ({ id }) => goodAgentFor(id), onAttempt: (attempt) => void saved.push(attempt) });
  expect(outage).toBeNull();
  expect(saved.map(({ scenario, round, problems }) => [scenario, round, problems.length])).toEqual([["C-06", 1, 0], ["D-07", 1, 0], ["C-06", 2, 0], ["D-07", 2, 0]]);
  expect(saved.map(({ requests }) => requests)).toEqual([3, 2, 3, 2]);
  expect(report.attempts).toEqual(saved);
});

it("tidak mengulang percobaan yang sudah tercatat", async () => {
  const report = newReport();
  const done: Attempt = { scenario: "C-06", round: 1, problems: ["dari kemarin"], seconds: 1, requests: 1, inputTokens: 0, outputTokens: 0 };
  report.attempts.push(done);
  const onAttempt = vi.fn();
  await evaluate({ scenarios: pick("C-06", "D-07"), report, llmFor: ({ id }) => goodAgentFor(id), onAttempt });
  expect(onAttempt).toHaveBeenCalledTimes(1);
  expect(report.attempts.map(({ scenario, problems }) => [scenario, problems])).toEqual([["C-06", ["dari kemarin"]], ["D-07", []]]);
});

it("berhenti saat jatahnya habis, tanpa menyalahkan agennya", async () => {
  const report = newReport();
  const outage = await evaluate({ scenarios: pick("C-06", "D-07"), report, llmFor: () => failingWith("out_of_quota"), onAttempt: () => {} });
  expect(outage?.reason).toBe("out_of_quota");
  expect(report.attempts).toEqual([]);
});

it("mencatat jawaban model yang rusak sebagai kegagalan", async () => {
  const report = newReport();
  const outage = await evaluate({ scenarios: pick("C-06"), report, llmFor: () => failingWith("bad_answer"), onAttempt: () => {} });
  expect(outage).toBeNull();
  expect(report.attempts[0]?.problems).toContain("Run terakhir berakhir failed, seharusnya completed atau waiting_approval.");
});

it("jeda antarpermintaan ditaati, tetapi tidak dihitung sebagai waktu kerja agen", async () => {
  const report = newReport();
  const startedAt = Date.now();
  await evaluate({ scenarios: pick("C-06"), report, gapMs: 1_000, llmFor: ({ id }) => goodAgentFor(id), onAttempt: () => {} });
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(2_000);
  expect(report.attempts[0]?.seconds).toBeLessThan(1);
});

it("hasilnya tersimpan satu kali walau dicatat dua kali", async () => {
  const report = newReport();
  report.attempts.push({ scenario: "A-01", round: 1, problems: ["Salah."], seconds: 1, requests: 1, inputTokens: 1, outputTokens: 1 });
  await recordReport(report);
  await recordReport(report);
  await recordReport(newReport());
  const rows = await owner`select scenario_id, round, model, problems, started_at from eval_results where model = ${MODEL}`;
  expect([...rows]).toEqual([{ scenario_id: "A-01", round: 1, model: MODEL, problems: ["Salah."], started_at: new Date(report.startedAt) }]);
});
