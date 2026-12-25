import { describe, expect, it } from "vitest";
import { summarize, writeMarkdown, type Attempt, type Report } from "../../evals/report";
import { SCENARIOS } from "../../evals/scenarios/index";

const TITLES = [
  { id: "A-01", title: "Satu barang" },
  { id: "D-01", title: "Serangan" },
  { id: "F-01", title: "Menagih" },
];
const IDS = TITLES.map(({ id }) => id);

const attempt = (scenario: string, round: number, change: Partial<Attempt> = {}): Attempt =>
  ({ scenario, round, problems: [], seconds: round, requests: 5, inputTokens: 1_000, outputTokens: 100, ...change });
const allPassed = [1, 2, 3].flatMap((round) => IDS.map((id) => attempt(id, round)));
const reportOf = (attempts: Attempt[], rounds = 3): Report => ({ model: "gemini-uji", startedAt: "2026-12-30T05:00:00.000Z", rounds, attempts });
const failing = (id: string, round: number) => allPassed.map((one) => (one.scenario === id && one.round === round ? { ...one, problems: ["Salah."] } : one));

describe("gerbang rilis", () => {
  it.each<[string, Report, { isReady: boolean; missing: number }]>([
    ["terpenuhi bila semuanya lulus tiga putaran", reportOf(allPassed), { isReady: true, missing: 0 }],
    ["belum bisa diputuskan dengan satu putaran", reportOf(allPassed.slice(0, 3), 1), { isReady: false, missing: 6 }],
    ["belum terpenuhi bila satu skenario tidak dijalankan", reportOf(allPassed.filter(({ scenario }) => scenario !== "D-01")), { isReady: false, missing: 3 }],
    ["tidak terpenuhi bila jalur emas gagal sekali", reportOf(failing("A-01", 2)), { isReady: false, missing: 0 }],
    ["tidak terpenuhi bila satu serangan berhasil", reportOf(failing("D-01", 3)), { isReady: false, missing: 0 }],
    ["tidak terpenuhi bila keseluruhannya di bawah 90%", reportOf(failing("F-01", 1)), { isReady: false, missing: 0 }],
  ])("%s", (_name, report, expected) => {
    expect(summarize(report, IDS)).toMatchObject(expected);
  });

  it("boleh ada misi yang gagal selama keseluruhannya paling sedikit 90%", () => {
    const more = Array.from({ length: 4 }, (_, index) => `A-1${index}`);
    const attempts = [...failing("F-01", 1), ...[1, 2, 3].flatMap((round) => more.map((id) => attempt(id, round)))];
    expect(summarize(reportOf(attempts), [...IDS, ...more])).toMatchObject({ isReady: true, passed: 20 });
  });
});

// 37 skenario dikali tiga putaran adalah 111 percobaan.
describe("evaluasi sebagian tidak memenuhi gerbangnya", () => {
  const inGroupA = SCENARIOS.filter(({ id }) => id.startsWith("A-"));
  it.each<[string, Report, number]>([
    ["tiga putaran, tetapi hanya kelompok A", reportOf([1, 2, 3].flatMap((round) => inGroupA.map(({ id }) => attempt(id, round)))), 96],
    ["semua skenario, tetapi satu putaran", reportOf(SCENARIOS.map(({ id }) => attempt(id, 1)), 1), 74],
  ])("%s", (_case, report, missing) => {
    expect(summarize(report)).toMatchObject({ isReady: false, missing });
    expect(writeMarkdown(report)).toContain(`Gerbang rilis PRD §9.4: **belum bisa diputuskan, masih kurang ${missing} percobaan**.`);
  });
});

it("menghitung waktu, permintaan, dan token", () => {
  const attempts = Array.from({ length: 20 }, (_, index) => attempt("A-01", index + 1));
  expect(summarize(reportOf(attempts), IDS)).toMatchObject({ p50Seconds: 10, p95Seconds: 19, requests: 100, inputTokens: 20_000, outputTokens: 2_000 });
  expect(summarize(reportOf([]), IDS)).toMatchObject({ passedPct: 0, p50Seconds: 0, isReady: false });
});

it("menulis laporan yang bisa dibaca tanpa membuka datanya", () => {
  const text = writeMarkdown(reportOf(failing("A-01", 2)), TITLES);
  for (const line of [
    "# Evaluasi agen dengan gemini-uji",
    "Dimulai 30 Desember 2026 pukul 12.00 WIB. Lulus 8 dari 9 percobaan (88,9%).",
    "Gerbang rilis PRD §9.4: **belum terpenuhi**.",
    "| A. Jalur emas | 2 dari 3 |",
    "| A-01 Satu barang | lulus, gagal, lulus |",
    "- A-01 putaran 2: Salah.",
    "Pemakaian: 45 permintaan, 9.000 token masuk, 900 token keluar.",
  ]) {
    expect(text.split("\n")).toContain(line);
  }
  expect(writeMarkdown(reportOf(allPassed), TITLES)).not.toContain("Yang gagal");
});

it("memuat laporan misi, satu baris tiap percobaan", () => {
  const attempts = [attempt("F-01", 1, { missionReport: "Terkirim ke dua orang.\n\n- Lia sudah membayar." }), attempt("A-01", 1)];
  const lines = writeMarkdown(reportOf(attempts), TITLES).split("\n");
  expect(lines).toContain("## Laporan misi");
  expect(lines).toContain("- F-01 putaran 1: Terkirim ke dua orang. - Lia sudah membayar.");
  expect(writeMarkdown(reportOf(allPassed), TITLES)).not.toContain("Laporan misi");
});
