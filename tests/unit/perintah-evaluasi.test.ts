import { describe, expect, it } from "vitest";
import { hasDailyLimit, modelSettings, pickScenarios, resumeCommand } from "../../evals/command";
import { unplayed } from "../../evals/evaluate";
import { SCENARIOS } from "../../evals/scenarios/index";

const idsOf = (only?: string) => pickScenarios(SCENARIOS, only).map(({ id }) => id);

describe("memilih skenario dengan --hanya", () => {
  it.each<[string, string, string[]]>([
    ["satu skenario", "B-02", ["B-02"]],
    ["satu kelompok", "F", ["F-01", "F-02", "F-03", "F-04"]],
    ["kelompok dan skenario", "F,B-02", ["B-02", "F-01", "F-02", "F-03", "F-04"]],
    ["daftar berkoma yang dipecah PowerShell", "A-01 A-03 B-02", ["A-01", "A-03", "B-02"]],
    ["spasi sesudah koma", " A-01, B-02 ", ["A-01", "B-02"]],
    ["awalan yang bukan nama kelompok", "A-0", []],
    ["tidak menyebut apa pun", "", []],
  ])("%s", (_case, only, expected) => expect(idsOf(only)).toEqual(expected));

  it("tanpa pilihan, semuanya dimainkan", () => expect(idsOf()).toEqual(SCENARIOS.map(({ id }) => id)));
});

// Model cadangan yang diam-diam menggantikan, atau gambar yang dibaca model lain, membuat laporannya menyebut nama yang salah.
describe("model yang bekerja selama evaluasi", () => {
  const always = { LLM_FALLBACK_CHAIN: "", LLM_JUDGE_RESERVE_PCT: "0" };
  it.each([
    ["tidak memilih model: pembaca gambar yang dipakai di produksi ikut diuji", undefined, always],
    ["memilih model yang sudah dipakai", "utama", always],
    ["memilih model lain: gambarnya juga dibaca model itu", "calon", { ...always, LLM_MODEL_AGENT: "calon", LLM_MODEL_VISION: "" }],
  ])("%s", (_case, wanted, expected) => expect(modelSettings({ LLM_MODEL_AGENT: "utama" }, wanted)).toEqual(expected));
});

it.each([
  ["utama=20, calon=500", "calon", true],
  ["utama=20,calon-lite=500", "calon", false],
  [undefined, "calon", false],
])("jatah harian %j memuat %s: %j", (limits, model, expected) => expect(hasDailyLimit({ LLM_DAILY_REQUEST_LIMITS: limits }, model)).toBe(expected));

describe("melanjutkan evaluasi yang terhenti", () => {
  it.each([
    ["membawa pilihan dan jedanya", { hanya: "A-01,B-02", jeda: "13" }, 'pnpm eval --lanjut="evals\\report\\x.json" --hanya="A-01,B-02" --jeda=13'],
    ["hanya menyebut yang diisi", { jeda: "0" }, 'pnpm eval --lanjut="evals\\report\\x.json"'],
  ])("perintahnya %s", (_case, options, expected) => expect(resumeCommand("evals\\report\\x.json", options)).toBe(expected));

  it("yang tersisa hanya pilihan yang belum dimainkan", () => {
    const attempt = (scenario: string, round: number) => ({ scenario, round, problems: [], seconds: 1, requests: 1, inputTokens: 0, outputTokens: 0 });
    const report = { model: "uji", startedAt: "", rounds: 2, attempts: [attempt("C-06", 1), attempt("A-01", 1), attempt("A-01", 2), attempt("A-02", 1)] };
    const left = unplayed(pickScenarios(SCENARIOS, "C-06,D-07"), report);
    expect(left.map(({ scenario, round }) => [scenario.id, round])).toEqual([["D-07", 1], ["C-06", 2], ["D-07", 2]]);
  });
});
