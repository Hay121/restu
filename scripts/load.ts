// Uji beban (PRD §9.1): banyak toko bekerja bersamaan, dan hasil di tiap toko harus sama dengan saat ia bekerja sendirian.
//   pnpm load                            20 toko di http://localhost:3000
//   pnpm load http://localhost:3200 40   alamat dan jumlah toko lain
// Hanya untuk aplikasi di komputer sendiri dengan LLM_MODE=fake, jadi tidak memakan jatah AI. Rahasia penyapunya dibaca dari
// .env.local, dan batas per alamat IP di sana harus longgar seperti di .env.example.
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import type { StageView } from "../src/agent/trace/stage.ts";
import { ORDERS } from "../src/db/seed/data.ts";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "../src/domain/demo/scenarios.ts";
import { formatRupiah } from "../src/lib/money.ts";
import { isAtRest, visitorOf, type Visit } from "./visitor.ts";

const [address = "http://localhost:3000", amount = "20"] = process.argv.slice(2);
const site = new URL(address).origin;
const SWEEP_MS = 1_000;
const { get, post, visit, stageOf } = visitorOf(site);

function stop(reason: string): never {
  console.error(reason);
  process.exit(1);
}

type Finding = { rule: string; slug: string; isRight: boolean; found: string };
const findings: Finding[] = [];
const times: Record<string, number[]> = {};
const time = (label: string, ms: number) => void (times[label] ??= []).push(ms);

// Satu toko: dua pelanggan menulis bersamaan dan berebut kopi yang sama, lalu tiap tombol ditekan dua kali bersamaan.
async function workInStore(store: Visit, otherCustomerId: string | undefined) {
  const expect = (rule: string, isRight: boolean, found: unknown) => void findings.push({ rule, slug: store.slug ?? "?", isRight, found: `${found}` });
  const sari = watch(stageOf(store, FIRST_SCENARIO.customer));
  const dimas = watch(stageOf(store, DISCOUNT_SCENARIO.customer));
  const before = await sari.sync(-1);

  const [ordered, asked] = await Promise.all([sari.say(FIRST_SCENARIO.text, "pesan sampai tautan bayar"), dimas.say(DISCOUNT_SCENARIO.text, "pesan sampai Kartu Restu")]);
  const [order] = newOrdersIn(ordered);
  expect("satu pesan menjadi satu pesanan dengan total yang benar", totalsIn(ordered) === "Rp204.000", totalsIn(ordered));
  const card = asked.approvals.find(({ status }) => status === "pending");
  expect("diskon 20% menunggu restu", card?.ruleId === "MND-DISC" && totalsIn(asked) === "Rp435.000", card?.card.title);

  const decision = { kind: "approve", value: 15, messagesSeen: 0 };
  const decided = await twice(() => dimas.press(`approvals/${card?.id}/decide`, { decision }));
  expect("tombol Setujui ditekan dua kali: hanya satu yang berlaku", statusesOf(decided) === "200, 409", statusesOf(decided));
  const billed = await dimas.follow(await dimas.sync(-1), (view) => isAtRest(view) && view.orders[0]?.payUrl != null);
  expect("diskon 15% dari pemilik ditagih satu kali", totalsIn(billed) === "Rp371.250" && billed.runs.length === 1, totalsIn(billed));

  const paidAt = Date.now();
  const ref = order?.payUrl?.replace("/bayar/", "") ?? "";
  await twice(() => post("/api/demo/simulate", store.cookie, new URLSearchParams({ ref }), { type: "application/x-www-form-urlencoded" }));
  const isShipped = (view: StageView) => isAtRest(view) && view.orders[0]?.shipment != null && view.runs.length > 1;
  const shipped = await sari.follow(await sari.sync(-1), isShipped);
  time("dibayar sampai nomor resi", Date.now() - paidAt);
  const waybill = shipped.orders[0]?.shipment?.waybill ?? "tidak ada resi";
  const announced = shipped.chat.filter(({ text }) => text.includes(waybill)).length;
  expect("dibayar dua kali: satu kurir, dan resinya dikabarkan satu kali", announced === 1 && shipped.runs.length === 2, `${waybill}, ${announced} kabar`);

  const unfinished = [...shipped.runs, ...billed.runs].filter(({ status }) => status !== "completed");
  expect("semua pekerjaan agen selesai", unfinished.length === 0, unfinished.map(({ status, error }) => error ?? status));
  const sold = soldBetween(before, shipped);
  expect("stoknya berkurang tepat sebanyak yang dipesan", sold === "KTH-HLM-200 7, KTH-KTL-150 1", sold);
  const audit = await (await sari.press("audit/verify")).json();
  expect("rantai auditnya utuh", audit.problem === null, `${audit.total} catatan`);
  const peek = await get(`/api/sync?customer=${otherCustomerId}`, store.cookie);
  expect("pelanggan toko lain tidak bisa dibuka", peek.status === 404, peek.status);
}

// Panggung yang mencatat kapan tiap langkah agen sampai di layar. Jamnya sama, karena server dan skrip ini satu komputer.
function watch(stage: ReturnType<typeof stageOf>) {
  const seen = new Set<string>();
  const note = (view: StageView) => {
    for (const event of view.runs.flatMap(({ events }) => events)) {
      if (event.kind !== "tool" || seen.has(event.id)) continue;
      time("langkah agen sampai di layar", Date.now() - Date.parse(event.at));
      seen.add(event.id);
    }
  };
  const follow = (view: StageView, isReached: (view: StageView) => boolean) => stage.follow(view, (latest) => (note(latest), isReached(latest)));
  const say = async (text: string, label: string) => {
    const startedAt = Date.now();
    const view = await follow(await (await stage.press("sim/messages", { text })).json(), isAtRest);
    time(label, Date.now() - startedAt);
    return view;
  };
  return { ...stage, follow, say };
}

const twice = (press: () => Promise<Response>) => Promise.all([press(), press()]);
const statusesOf = (answers: Response[]) => answers.map(({ status }) => status).sort().join(", ");
const newOrdersIn = ({ orders }: StageView) => orders.filter(({ code }) => Number(code.replace("KTH-", "")) > 1000 + ORDERS.length);
const totalsIn = (view: StageView) => newOrdersIn(view).map(({ totalIdr }) => formatRupiah(totalIdr)).join(" dan ");

// Barang yang tidak lagi bisa dibeli orang lain, sejak keadaan yang pertama.
function soldBetween(before: StageView, after: StageView) {
  const left = new Map(after.contents.products.map(({ sku, stock, reserved }) => [sku, stock - reserved]));
  const changes = before.contents.products.map(({ sku, stock, reserved }) => ({ sku, qty: stock - reserved - (left.get(sku) ?? 0) }));
  return changes.filter(({ qty }) => qty !== 0).map(({ sku, qty }) => `${sku} ${qty}`).sort().join(", ");
}

function percentile(values: number[], percent: number) {
  const sorted = values.toSorted((one, other) => one - other);
  return sorted[Math.ceil((percent / 100) * sorted.length) - 1] ?? 0;
}

if (!["localhost", "127.0.0.1"].includes(new URL(site).hostname)) stop("Uji beban hanya untuk aplikasi di komputer sendiri.");
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const health = await get("/api/health").catch(() => stop(`Tidak ada aplikasi yang menjawab di ${site}. Nyalakan dulu dengan: pnpm start`));
if ((await health.json()).checks.llm !== "tanpa AI") stop("Aplikasinya memakai AI sungguhan. Nyalakan dengan LLM_MODE=fake.");

const stores = await Promise.all(Array.from({ length: Number(amount) }, visit));
const refused = stores.find(({ location }) => location !== "/demo");
if (refused) stop(`Ada toko yang tidak jadi dibuat (${refused.location}). Naikkan DEMO_SANDBOX_PER_IP_PER_HOUR di .env.local.`);
for (const { ms } of stores) time("membuka toko", ms);

// Penyapu berkala ikut berebut run selama tokonya sibuk. Di produksi ia datang semenit sekali.
let isWorking = true;
const sweeping = (async () => {
  for (; isWorking; await sleep(SWEEP_MS)) {
    const swept = await fetch(`${site}/api/internal/tick`, { method: "POST", headers: { authorization: `Bearer ${process.env.INTERNAL_CRON_SECRET}` } });
    if (swept.status !== 202) stop(`Penyapu menjawab ${swept.status}. INTERNAL_CRON_SECRET harus sama dengan milik aplikasinya.`);
  }
})();
await Promise.all(stores.map((store, index) => workInStore(store, stageOf(stores[(index + 1) % stores.length] ?? store, FIRST_SCENARIO.customer).customerId)));
isWorking = false;
await sweeping;

const isEveryoneApart = new Set(stores.map(({ slug }) => slug)).size === stores.length;
console.log(`${isEveryoneApart ? "lulus" : "GAGAL"}  ${stores.length} toko dibuka bersamaan, semuanya berbeda`);
for (const [rule, found] of Object.entries(Object.groupBy(findings, (finding) => finding.rule))) {
  const wrong = (found ?? []).filter(({ isRight }) => !isRight);
  console.log(`${wrong.length === 0 ? "lulus" : "GAGAL"}  ${rule}${wrong.length > 0 ? `, kecuali di ${wrong.length} toko` : ""}`);
  for (const { slug, found: value } of wrong) console.log(`       ${slug}: ${value}`);
}
console.log("\nWaktu dalam detik (P50, lalu P95)");
for (const [label, values] of Object.entries(times)) console.log(`  ${label}: ${[50, 95].map((percent) => (percentile(values, percent) / 1_000).toFixed(1)).join(", lalu ")}`);
process.exitCode = isEveryoneApart && findings.every(({ isRight }) => isRight) ? 0 : 1;
