// Menguji agen dengan model sungguhan, di toko sementara yang dihapus lagi. Memakai jatah harian model di .env.local.
//   pnpm eval                                semua skenario, satu putaran, dengan LLM_MODEL_AGENT
//   pnpm eval --hanya=A,B-02 --putaran=3     kelompok A dan skenario B-02, tiga putaran
//   pnpm eval --model=<id> --jeda=13         model lain, paling cepat satu permintaan tiap 13 detik
//   pnpm eval --lanjut=evals/report/x.json   meneruskan yang terhenti karena jatahnya habis
//   pnpm eval --catat=evals/report/x.json    menampilkan laporan lama di Uji Batas, tanpa memanggil model
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { agentLlm } from "../src/agent/llm/models.ts";
import { JUDGE_STORE_ID } from "../src/domain/demo/judge.ts";
import { env } from "../src/lib/env.ts";
import { hasDailyLimit, modelSettings, pickScenarios, resumeCommand } from "./command.ts";
import { evaluate, unplayed } from "./evaluate.ts";
import { recordReport, summarize, writeMarkdown, type Report } from "./report.ts";
import { SCENARIOS } from "./scenarios/index.ts";

const FOLDER = join("evals", "report");
const REQUESTS_PER_SCENARIO = 6; // Perkiraan, untuk mengingatkan sebelum jatahnya terpakai.

const { values: options } = parseArgs({
  options: {
    hanya: { type: "string" },
    putaran: { type: "string", default: "1" },
    model: { type: "string" },
    jeda: { type: "string", default: "0" },
    lanjut: { type: "string" },
    catat: { type: "string" },
  },
});

function stop(reason: string): never {
  console.error(reason);
  process.exit(1);
}

const readReport = (path: string): Report => JSON.parse(readFileSync(path, "utf8")) as Report;

// Yang diuji agennya. Pembayaran dan kurir selalu simulasi, supaya layanan gangguannya bisa diatur dan tidak ada pesanan sungguhan.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
Object.assign(process.env, { PAYMENT_PROVIDER: "mock", SHIPPING_PROVIDER: "mock" });

if (options.catat) {
  await recordReport(readReport(options.catat));
  console.log("Tercatat. Laporan ini sekarang tampil di Uji Batas.");
  process.exit(0);
}

const resumed = options.lanjut ? readReport(options.lanjut) : null;
const wanted = resumed?.model ?? options.model;
Object.assign(process.env, modelSettings(process.env, wanted));
if (wanted && !hasDailyLimit(process.env, wanted)) stop(`Tulis dulu jatah harian ${wanted} di LLM_DAILY_REQUEST_LIMITS.`);
const config = env();
if (config.LLM_MODE !== "live") stop("Evaluasi memakai model sungguhan. Isi LLM_MODE=live, kunci, dan modelnya di .env.local (docs/PEMASANGAN.md bagian 4).");

const scenarios = pickScenarios(SCENARIOS, options.hanya);
if (scenarios.length === 0) stop(`Tidak ada skenario yang cocok dengan ${options.hanya}.`);

const report: Report = resumed ?? { model: config.LLM_MODEL_AGENT ?? "", startedAt: new Date().toISOString(), rounds: Number(options.putaran), attempts: [] };
if (!Number.isInteger(report.rounds) || report.rounds < 1) stop("--putaran harus bilangan bulat, paling sedikit 1.");
const gapMs = Number(options.jeda) * 1_000;
if (!(gapMs >= 0)) stop("--jeda ditulis dalam detik.");

const left = unplayed(scenarios, report).length;
console.log(`${report.model}: ${left} percobaan, sekitar ${left * REQUESTS_PER_SCENARIO} permintaan. Jatahnya ${config.LLM_DAILY_REQUEST_LIMITS[report.model]} permintaan sehari.\n`);

mkdirSync(FOLDER, { recursive: true });
const path = options.lanjut ?? join(FOLDER, `${report.startedAt.slice(0, 16).replace(":", ".")}-${report.model}.json`);
const llm = agentLlm(JUDGE_STORE_ID, config);
const outage = await evaluate({
  scenarios,
  report,
  gapMs,
  llmFor: () => llm,
  onAttempt({ scenario, round, problems, seconds }) {
    writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`); // Disimpan tiap kali, jadi yang terputus bisa dilanjutkan.
    console.log(`${problems.length === 0 ? "lulus" : "GAGAL"}  ${scenario} putaran ${round} (${seconds} detik)`);
    for (const problem of problems) console.log(`       ${problem}`);
  },
});

const nextStep = report.attempts.length > 0 ? `Yang sudah selesai tersimpan. Lanjutkan dengan: ${resumeCommand(path, options)}` : "Belum ada yang selesai, jadi ulangi perintah yang sama nanti.";
if (outage) stop(`\nBerhenti: ${outage.message}\n${nextStep}`);
writeFileSync(path.replace(/\.json$/, ".md"), writeMarkdown(report));
await recordReport(report);
const { passed, isReady } = summarize(report);
console.log(`\nLulus ${passed} dari ${report.attempts.length}. Gerbang rilis ${isReady ? "terpenuhi" : "belum terpenuhi"}. Laporannya ${path.replace(/\.json$/, ".md")}.`);
process.exit(0);
