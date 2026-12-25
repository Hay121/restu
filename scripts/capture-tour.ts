// Merekam skenario 1, 2, 3, dan 5 untuk Mode Tur (PRD §8.5), lalu menyimpannya di src/app/tur/rekaman.
//   pnpm tour:capture                       http://localhost:3000
//   pnpm tour:capture https://alamat-situs  situs yang sudah dipasang, supaya yang terekam AI asli
// Skrip ini membuka satu toko demo dan menekan tombol yang sama seperti pengunjung. Dengan AI asli, satu kali jalan memakai
// kira-kira 30 permintaan dari jatah harian. Berkas lama baru diganti bila keempatnya berhasil.
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { SCRIPT_MODEL_ID } from "../src/agent/llm/demo-script.ts";
import type { StageView } from "../src/agent/trace/stage.ts";
import { GUIDE, type GuideStep } from "../src/domain/demo/scenarios.ts";
import { changeBetween, type Frame, type Recording } from "../src/lib/recording.ts";

const site = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const folder = new URL("../src/app/tur/rekaman/", import.meta.url);
// Ponsel siapa yang terlihat. Misi tagihnya mengirim pesan ke Fajar, jadi hasilnya ikut tampil.
const PHONES: Record<number, string> = { 1: "Sari Wulandari", 2: "Dimas Aryo", 3: "Sari Wulandari", 5: "Fajar Nugroho" };
const OWNERS_DISCOUNT = 15; // Yang diminta 20%. Pemilik mengubahnya, seperti di skenario PRD.
const LOOK_MS = 2_000; // Penonton melihat keadaan awalnya dulu.
const THINK_MS = 5_000; // Pemilik membaca kartunya sebelum memutuskan.
const LIMIT_MS = 4 * 60_000;

async function call(path: string, cookie: string, body?: object): Promise<StageView> {
  const options = body && { method: "POST", headers: { origin: site, cookie, "content-type": "application/json" }, body: JSON.stringify(body) };
  const response = await fetch(site + path, options ?? { headers: { cookie } });
  if (!response.ok) throw new Error(`${path} dijawab ${response.status}: ${await response.text()}`);
  return response.json();
}

async function openStore() {
  const response = await fetch(`${site}/api/demo/start`, { method: "POST", headers: { origin: site }, redirect: "manual" });
  const target = response.headers.get("location");
  if (target !== "/demo") throw new Error(`Toko demonya tidak terbuka, malah diarahkan ke ${target}.`);
  const [cookie = ""] = (response.headers.getSetCookie()[0] ?? "").split(";");
  const page = await (await fetch(`${site}/demo`, { headers: { cookie } })).text();
  const customers = new Map([...page.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)].map(([, id, name]) => [name, id]));
  return { cookie, customers };
}

// Yang tidak dipakai layar tayangan tidak ikut disimpan, termasuk pekerjaan sebelum rekaman ini (known). Tautan dan berkasnya
// dibuang, karena tokonya nanti terhapus.
function clean(view: StageView, known: string[]): StageView {
  const { customers } = view.contents;
  const orders = view.orders.map((order) => ({ ...order, payUrl: null }));
  const runs = view.runs.filter(({ id }) => !known.includes(id)).map((run) => ({ ...run, files: [] }));
  const lean = { ...view, cursor: 0, askAgainMs: null, guideDone: [], orders, runs, contents: { customers, orders: [], products: [] } };
  return JSON.parse(JSON.stringify(lean).replaceAll(/https?:\/\/[^\s"\\]+/g, (link) => (link.includes("/kuitansi/") ? "(tautan kuitansi)" : "(tautan bayar)")));
}

async function record({ number, text }: GuideStep, { cookie, customers }: Awaited<ReturnType<typeof openStore>>): Promise<Recording<StageView>> {
  const customerId = customers.get(PHONES[number] ?? "");
  const read = (after: number) => call(`/api/sync?customer=${customerId}&after=${after}`, cookie);
  const press = (path: string, body: object) => call(`/api/${path}`, cookie, { customerId, ...body });

  let view = await read(-1);
  const known = view.runs.map(({ id }) => id);
  const unpaid = view.orders.find(({ demoSteps }) => demoSteps.includes("pay"));

  const startedAt = Date.now();
  const frames: Frame<StageView>[] = [];
  let shown: Partial<StageView> = {};
  const show = () => {
    const change = changeBetween(shown, clean(view, known));
    if (Object.keys(change).length > 0) frames.push({ at: frames.length > 0 ? Date.now() - startedAt : 0, change });
    shown = { ...shown, ...change };
  };
  const isOver = () => {
    const runs = view.runs.filter(({ id }) => !known.includes(id));
    const failed = runs.find(({ status }) => status === "failed" || status === "cancelled");
    if (failed) throw new Error(`Langkah ${number} berhenti karena ${failed.error}.`);
    return runs.length > 0 && runs.every(({ status }) => status === "completed") && view.activity === "idle" && !view.isMissionActive;
  };

  show();
  await sleep(LOOK_MS);
  view = await (number === 5 ? press("missions", { text }) : text ? press("sim/messages", { text }) : press("demo/step", { orderCode: unpaid?.code, step: "pay" }));
  for (show(); !isOver(); show()) {
    if (Date.now() - startedAt > LIMIT_MS) throw new Error(`Langkah ${number} belum selesai dalam ${LIMIT_MS / 60_000} menit.`);
    const card = view.approvals.find(({ status }) => status === "pending");
    if (card) {
      await sleep(THINK_MS);
      const value = card.card.form?.field === "percent" ? OWNERS_DISCOUNT : undefined;
      view = await press(`approvals/${card.id}/decide`, { decision: { kind: "approve", value, messagesSeen: card.newMessages.length } });
    } else {
      await sleep(view.askAgainMs ?? 1_000);
      view = await read(view.cursor);
    }
  }
  const models = [...new Set(view.runs.flatMap((run) => (known.includes(run.id) ? [] : run.models)))];
  return { step: number, recordedAt: new Date(startedAt).toISOString(), models, frames };
}

const store = await openStore();
const recordings: Recording<StageView>[] = [];
for (const step of GUIDE.filter(({ number }) => number in PHONES)) {
  const recording = await record(step, store);
  recordings.push(recording);
  const seconds = Math.round((recording.frames.at(-1)?.at ?? 0) / 1_000);
  console.log(`${step.number}. ${step.title}: ${seconds} detik, ${recording.frames.length} perubahan layar, model ${recording.models.join(", ")}`);
}

mkdirSync(folder, { recursive: true });
for (const { frames, ...facts } of recordings) {
  // Satu perubahan per baris, supaya diff-nya terbaca.
  writeFileSync(new URL(`${facts.step}.json`, folder), `${JSON.stringify(facts).slice(0, -1)},"frames":[\n${frames.map((frame) => JSON.stringify(frame)).join(",\n")}\n]}\n`);
}
if (recordings.some(({ models }) => models.includes(SCRIPT_MODEL_ID))) console.log("Ini rekaman tanpa AI, dan Mode Tur akan menyebutnya begitu. Rekam ulang di situs yang memakai AI asli sebelum beku kode.");
