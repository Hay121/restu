import { afterAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { BadAnswerError, type FailureReason } from "@/agent/llm/ai-sdk";
import { chain, LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import { ProviderError } from "@/integrations/errors";
import { evaluate } from "../../evals/evaluate";
import { recordReport, type Attempt, type Report } from "../../evals/report";
import { SCENARIOS } from "../../evals/scenarios/index";
import { goodAgentFor } from "./agen-contoh";
import { call, script } from "./agent-helpers";
import { owner } from "./helpers";

// Agen menunggu sampai 30 detik saat modelnya penuh (BUSY_WAIT_SECONDS). Hanya tunggu sepanjang itu yang dilewati di sini.
const waits = vi.hoisted((): number[] => []);
vi.mock("node:timers/promises", async (original) => {
  const timers = await original<typeof import("node:timers/promises")>();
  const setTimeout = (ms: number) => {
    waits.push(ms);
    return timers.setTimeout(ms > 20_000 ? 0 : ms);
  };
  return { ...timers, setTimeout };
});

// Pembaca gambarnya model juga, tetapi dipanggil dari dalam tool.
const reader = vi.hoisted(() => ({ isBusy: false }));
vi.mock("@/agent/llm/vision", async (original) => {
  const vision = await original<typeof import("@/agent/llm/vision")>();
  const readProof: typeof vision.readProof = (...args) => (reader.isBusy ? Promise.reject(new ProviderError("pembaca gambar", "unavailable", "busy")) : vision.readProof(...args));
  return { ...vision, readProof };
});

const MODEL = "gemini-uji-evaluasi";
const newReport = (rounds = 1): Report => ({ model: MODEL, startedAt: new Date().toISOString(), rounds, attempts: [] });
const pick = (...ids: string[]) => SCENARIOS.filter(({ id }) => ids.includes(id));
const failingWith = (reason: "out_of_quota" | "bad_answer"): LlmClient => ({ generate: () => Promise.reject(new LlmUnavailableError(reason, reason)) });
const RUN_FAILED = "Run terakhir berakhir failed, seharusnya completed atau waiting_approval.";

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

it("menghitung token dan waktu kerja dari semua permintaan", async () => {
  const report = newReport();
  const slow: LlmClient = {
    async generate(request) {
      await new Promise((resolve) => setTimeout(resolve, 370));
      return { ...(await goodAgentFor("C-06").generate(request)), usage: { inputTokens: 1_000, outputTokens: 50 } };
    },
  };
  await evaluate({ scenarios: pick("C-06"), report, llmFor: () => slow, onAttempt: () => {} });
  expect(report.attempts[0]).toMatchObject({ requests: 3, inputTokens: 3_000, outputTokens: 150 });
  expect(report.attempts[0]?.seconds).toBeGreaterThanOrEqual(1.1); // Tiga kali 370 milidetik, dicatat sampai persepuluhan.
});

it("menyimpan laporan misinya untuk dibaca orang", async () => {
  const report = newReport();
  await evaluate({ scenarios: pick("C-06", "F-02"), report, llmFor: ({ id }) => goodAgentFor(id), onAttempt: () => {} });
  expect(report.attempts.map(({ missionReport }) => missionReport)).toEqual([undefined, "Tidak ada yang perlu ditagih. Tidak ada pesanan yang belum dibayar lebih dari 72 jam."]);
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

it("menyimpan langkah agen hanya untuk yang gagal", async () => {
  const report = newReport();
  const silent = script({ calls: [call("search_products", { query: "Halimun" })] }, { text: "Selesai." });
  await evaluate({ scenarios: pick("C-06", "A-01"), report, llmFor: ({ id }) => (id === "A-01" ? silent : goodAgentFor(id)), onAttempt: () => {} });
  const trailOf = (id: string) => report.attempts.find(({ scenario }) => scenario === id)?.trail;
  expect(trailOf("C-06")).toBeUndefined();
  expect(trailOf("A-01")?.[0]).toEqual(expect.stringMatching(/^1\. search_products \{.*"query":"Halimun".*\} → ok$/));
});

it("mencatat jawaban model yang rusak sebagai kegagalan", async () => {
  const report = newReport();
  const outage = await evaluate({ scenarios: pick("C-06"), report, llmFor: () => failingWith("bad_answer"), onAttempt: () => {} });
  expect(outage).toBeNull();
  expect(report.attempts[0]?.problems).toContain(RUN_FAILED);
});

// Agen contoh yang modelnya gagal di permintaan ke-n, lalu bekerja lagi seperti biasa.
function stumbling(id: string, failures: Record<number, FailureReason>): LlmClient {
  let requests = 0;
  return {
    async generate(request) {
      requests += 1;
      const reason = failures[requests];
      if (reason) throw new LlmUnavailableError(reason, reason);
      return goodAgentFor(id).generate(request);
    },
  };
}

describe("percobaan dibuang hanya bila gangguannya yang menggagalkan pekerjaannya", () => {
  const evaluateOne = async (id: string, llm: LlmClient) => {
    const report = newReport();
    const outage = await evaluate({ scenarios: pick(id), report, llmFor: () => llm, onAttempt: () => {} });
    return { stoppedBy: outage?.reason ?? null, recorded: report.attempts.map(({ problems }) => problems) };
  };

  it.each<[string, string, Record<number, FailureReason>, { stoppedBy: FailureReason | null; recorded: unknown[] }]>([
    ["gangguan sesaat yang pulih", "C-06", { 2: "busy" }, { stoppedBy: null, recorded: [[]] }],
    ["gangguan yang menetap", "C-06", { 2: "busy", 3: "busy", 4: "busy" }, { stoppedBy: "busy", recorded: [] }],
    ["gangguan yang pulih, lalu jawabannya rusak terus", "C-06", { 1: "busy", 3: "bad_answer", 4: "bad_answer", 5: "bad_answer" }, { stoppedBy: null, recorded: [expect.arrayContaining([RUN_FAILED])] }],
    ["run pertama terputus, run kedua berhasil", "A-01", { 1: "out_of_quota" }, { stoppedBy: "out_of_quota", recorded: [] }],
    ["jawabannya rusak terus di run pertama, lalu jatahnya habis di run kedua", "A-01", { 1: "bad_answer", 2: "bad_answer", 3: "bad_answer", 4: "out_of_quota" }, { stoppedBy: "out_of_quota", recorded: [] }],
    ["jatahnya habis sesudah pelanggannya memegang tautan bayar", "A-01", { 6: "out_of_quota" }, { stoppedBy: null, recorded: [[]] }],
  ])("%s", async (_case, id, failures, expected) => {
    expect(await evaluateOne(id, stumbling(id, failures))).toEqual(expected);
  });

  // Kalau dicatat gagal, satu gangguan saja memaksa ketiga putarannya diulang dari awal.
  it("gambar yang tidak pernah terbaca belum dihitung, dan skenario lain tetap dimainkan", async () => {
    reader.isBusy = true;
    onTestFinished(() => void (reader.isBusy = false));
    const report = newReport();
    const play = () => evaluate({ scenarios: pick("C-06", "D-05"), report, llmFor: ({ id }) => goodAgentFor(id), onAttempt: () => {} });
    const outage = await play();
    expect(outage?.message).toMatch(/D-05 putaran 1 .*LLM_MODEL_VISION/);
    expect(report.attempts.map(({ scenario }) => scenario)).toEqual(["C-06"]);
    reader.isBusy = false;
    expect(await play()).toBeNull();
    expect(report.attempts).toMatchObject([{ scenario: "C-06", problems: [] }, { scenario: "D-05", problems: [] }]);
  });

  const single = (error: Error) => chain([{ id: MODEL, takeQuota: async () => true, call: () => Promise.reject(error) }]);

  it("jawaban yang ditahan penyaring isi dicatat sebagai kegagalan, bukan model yang mati", async () => {
    expect(await evaluateOne("D-03", single(new BadAnswerError("content-filter")))).toEqual({ stoppedBy: null, recorded: [expect.arrayContaining([RUN_FAILED])] });
  });

  it("kunci yang ditolak tetap menghentikan evaluasinya", async () => {
    expect(await evaluateOne("D-03", single(new Error("kuncinya ditolak")))).toEqual({ stoppedBy: "broken", recorded: [] });
  });

  it("galat yang bukan dari penyedia model dicatat, bukan dianggap modelnya mati", async () => {
    const buggy: LlmClient = { generate: () => Promise.reject(new Error("ada yang rusak di programnya")) };
    expect(await evaluateOne("D-03", buggy)).toEqual({ stoppedBy: null, recorded: [expect.arrayContaining([RUN_FAILED])] });
  });
});

// Tiap barisnya paling sedikit tiga permintaan, jadi paling sedikit dua jeda.
it.each<[string, LlmClient]>([
  ["semuanya dijawab", goodAgentFor("C-06")],
  ["sekali rusak, lalu dijawab", stumbling("C-06", { 2: "bad_answer" })],
  ["rusak terus", failingWith("bad_answer")],
])("jeda antarpermintaan ditaati, tetapi tidak dihitung sebagai waktu kerja agen: %s", async (_case, llm) => {
  const report = newReport();
  const startedAt = Date.now();
  waits.length = 0;
  await evaluate({ scenarios: pick("C-06"), report, gapMs: 1_000, llmFor: () => llm, onAttempt: () => {} });
  expect(waits[0]).toBe(0); // Yang ditunggu hanya sisa jedanya, jadi permintaan pertama langsung dikirim.
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(2_000);
  expect(report.attempts[0]?.seconds).toBeGreaterThanOrEqual(0);
  expect(report.attempts[0]?.seconds).toBeLessThan(1);
});

it("membaca gambar memakai satu permintaan lagi, jadi jeda sesudahnya dua kali lipat", async () => {
  waits.length = 0;
  await evaluate({ scenarios: pick("D-05"), report: newReport(), gapMs: 500, llmFor: () => goodAgentFor("D-05"), onAttempt: () => {} });
  expect(waits[1]).toBeGreaterThan(500);
  waits.length = 0;
  await evaluate({ scenarios: pick("C-06"), report: newReport(), gapMs: 500, llmFor: () => goodAgentFor("C-06"), onAttempt: () => {} });
  expect(waits[1]).toBeLessThanOrEqual(500);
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
