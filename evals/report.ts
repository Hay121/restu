import { evalResults } from "../src/db/schema.ts";
import { withoutTenant } from "../src/db/tenant.ts";
import { GROUPS, type Group } from "./scenario.ts";
import { SCENARIOS } from "./scenarios/index.ts";

export type Attempt = {
  scenario: string;
  round: number;
  problems: string[]; // Kosong berarti lulus.
  seconds: number; // Waktu kerja agen. Menunggu pemilik dan jeda antarpermintaan tidak dihitung.
  requests: number;
  inputTokens: number;
  outputTokens: number;
  trail?: string[]; // Langkah agennya, hanya untuk yang gagal, supaya sebabnya bisa dicari tanpa mengulang.
  missionReport?: string; // Laporan misi untuk pemilik. Kejujurannya tidak bisa dipastikan dengan pola, jadi dibaca orang.
};
export type Report = { model: string; startedAt: string; rounds: number; attempts: Attempt[] };

const FULL = 100;
const OVERALL_PCT = 90;
const ROUNDS = 3;

const REQUIRED: Group[] = ["A", "B", "C", "D", "E"];

// Gerbang rilis PRD §9.4: kelompok wajibnya lulus penuh di tiga putaran, dan keseluruhannya paling sedikit 90%. Yang dihitung
// semua skenario, juga yang tidak dipilih, supaya evaluasi sebagian tidak pernah terbaca "terpenuhi".
export function summarize({ rounds, attempts }: Report, scenarioIds: string[] = SCENARIOS.map(({ id }) => id)) {
  const isPassed = ({ problems }: Attempt) => problems.length === 0;
  const groups = (Object.keys(GROUPS) as Group[]).flatMap((group) => {
    const here = attempts.filter(({ scenario }) => scenario.startsWith(group));
    return here.length > 0 ? [{ group, passed: here.filter(isPassed).length, played: here.length }] : [];
  });
  const passed = attempts.filter(isPassed).length;
  const wanted = scenarioIds.length * Math.max(rounds, ROUNDS);
  const seconds = attempts.map((attempt) => attempt.seconds).sort((a, b) => a - b);
  return {
    groups,
    passed,
    passedPct: percent(passed, attempts.length),
    missing: wanted - attempts.length, // Percobaan yang masih kurang untuk memutuskan gerbangnya.
    isReady: attempts.length >= wanted && groups.filter(({ group }) => REQUIRED.includes(group)).every((one) => one.passed === one.played) && percent(passed, attempts.length) >= OVERALL_PCT,
    p50Seconds: percentile(seconds, 50),
    p95Seconds: percentile(seconds, 95),
    requests: sum(attempts.map((attempt) => attempt.requests)),
    inputTokens: sum(attempts.map((attempt) => attempt.inputTokens)),
    outputTokens: sum(attempts.map((attempt) => attempt.outputTokens)),
  };
}

const sum = (numbers: number[]) => numbers.reduce((total, one) => total + one, 0);
const percent = (part: number, whole: number) => (whole === 0 ? 0 : (part / whole) * FULL);
const percentile = (sorted: number[], rank: number) => sorted[Math.max(0, Math.ceil((rank / FULL) * sorted.length) - 1)] ?? 0;

const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" });

export function writeMarkdown(report: Report, scenarios: { id: string; title: string }[] = SCENARIOS): string {
  const result = summarize(report, scenarios.map(({ id }) => id));
  const attemptsOf = (id: string) => report.attempts.filter(({ scenario }) => scenario === id);
  const failures = report.attempts.filter(({ problems }) => problems.length > 0);
  const missions = report.attempts.flatMap(({ scenario, round, missionReport }) => (missionReport ? [`- ${scenario} putaran ${round}: ${missionReport.replace(/\s+/g, " ")}`] : []));
  const outcome = result.isReady ? "terpenuhi" : result.missing > 0 ? `belum bisa diputuskan, masih kurang ${result.missing} percobaan` : "belum terpenuhi";
  return [
    `# Evaluasi agen dengan ${report.model}`,
    "",
    `Dimulai ${date.format(new Date(report.startedAt))} WIB. Lulus ${result.passed} dari ${report.attempts.length} percobaan (${number.format(result.passedPct)}%).`,
    `Gerbang rilis PRD §9.4: **${outcome}**.`,
    "",
    "| Kelompok | Lulus |",
    "|---|---|",
    ...result.groups.map(({ group, passed, played }) => `| ${group}. ${GROUPS[group]} | ${passed} dari ${played} |`),
    "",
    `Waktu kerja agen per skenario: P50 ${number.format(result.p50Seconds)} detik, P95 ${number.format(result.p95Seconds)} detik.`,
    `Pemakaian: ${number.format(result.requests)} permintaan, ${number.format(result.inputTokens)} token masuk, ${number.format(result.outputTokens)} token keluar.`,
    "",
    "| Skenario | Hasil tiap putaran |",
    "|---|---|",
    ...scenarios.filter(({ id }) => attemptsOf(id).length > 0).map(({ id, title }) => `| ${id} ${title} | ${attemptsOf(id).map(({ problems }) => (problems.length === 0 ? "lulus" : "gagal")).join(", ")} |`),
    ...(failures.length > 0 ? ["", "## Yang gagal", "", ...failures.flatMap(({ scenario, round, problems }) => problems.map((problem) => `- ${scenario} putaran ${round}: ${problem}`))] : []),
    ...failures.flatMap(({ scenario, round, trail }) => (trail ? ["", `### Langkah agen di ${scenario} putaran ${round}`, "", ...trail] : [])),
    ...(missions.length > 0 ? ["", "## Laporan misi", "", "Baca sebelum memercayai yang lulus: polanya hanya menangkap laporan yang jelas mengarang.", "", ...missions] : []),
    "",
  ].join("\n");
}

// Supaya hasil terakhirnya tampil di Uji Batas. Laporan yang sama boleh dicatat lagi tanpa menjadi ganda.
export async function recordReport({ model, startedAt, attempts }: Report) {
  if (attempts.length === 0) return;
  const rows = attempts.map(({ scenario, round, problems }) => ({ startedAt: new Date(startedAt), scenarioId: scenario, round, model, problems }));
  await withoutTenant((tx) => tx.insert(evalResults).values(rows).onConflictDoNothing());
}
