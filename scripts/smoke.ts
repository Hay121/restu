// Uji asap: memastikan aplikasi yang sedang berjalan benar-benar bisa dipakai pengunjung.
//   pnpm smoke                       http://localhost:3000
//   pnpm smoke https://alamat-situs  situs yang sudah dipasang; versinya harus sama dengan commit lokal
// Tiap kali jalan membuat dua toko demo dan menjalankan skenario 1 satu kali. Di situs dengan LLM_MODE=live itu
// memakai kira-kira 5 sampai 8 permintaan dari jatah AI harian.
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { SCRIPT_MODEL_ID } from "../src/agent/llm/demo-script.ts";
import type { StageView } from "../src/agent/trace/stage.ts";
import { CUSTOMERS, ORDERS, PRODUCTS, STORE } from "../src/db/seed/data.ts";
import { FIRST_SCENARIO } from "../src/domain/demo/scenarios.ts";
import { formatRupiah } from "../src/lib/money.ts";

const site = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const isLocal = new URL(site).hostname === "localhost";
const START_TIMEOUT_MS = 20_000;
const SCENARIO_TIMEOUT_MS = 90_000;

let failures = 0;
function check(label: string, passed: boolean, detail = "") {
  if (!passed) failures += 1;
  console.log(`${passed ? "lulus" : "GAGAL"}  ${label}${detail && `: ${detail}`}`);
}

const get = (path: string, cookie = "") => fetch(site + path, { headers: { cookie }, redirect: "manual" });
const post = (path: string, cookie: string, body: BodyInit, type = "application/json") =>
  fetch(site + path, { method: "POST", headers: { origin: site, cookie, "content-type": type }, body, redirect: "manual" });

// Di CI server baru saja dinyalakan, jadi ditunggu sebentar.
async function waitUntilReady() {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      return await get("/api/health");
    } catch {
      await setTimeout(500);
    }
  }
  console.error(`Tidak ada aplikasi yang menjawab di ${site}. Nyalakan dulu dengan: pnpm start`);
  process.exit(1);
}

// Menekan "Coba demo" sebagai pengunjung baru, lalu membuka tokonya.
async function visit() {
  const startedAt = Date.now();
  const response = await fetch(`${site}/api/demo/start`, { method: "POST", headers: { origin: site }, redirect: "manual" });
  const [cookie = ""] = (response.headers.getSetCookie()[0] ?? "").split(";");
  const page = await (await get("/demo", cookie)).text();
  return {
    cookie,
    location: response.headers.get("location"),
    seconds: (Date.now() - startedAt) / 1_000,
    page,
    slug: page.match(new RegExp(`${STORE.slugPrefix}-[0-9a-f]{8}`))?.[0],
  };
}

// Mengirim teks cepat pertama lalu menunggu agen selesai, lewat rute yang sama dengan yang dipakai layar.
async function playFirstScenario({ cookie, page }: { cookie: string; page: string }) {
  const customer = page.match(new RegExp(`<option value="([^"]+)"[^>]*>${FIRST_SCENARIO.customer}<`))?.[1];
  const startedAt = Date.now();
  const sent = await post("/api/sim/messages", cookie, JSON.stringify({ customerId: customer, text: FIRST_SCENARIO.text }));
  if (!sent.ok) return check("pesan pelanggan diterima", false, `${sent.status} ${await sent.text()}`);

  const sync = async (after: number): Promise<StageView> => (await get(`/api/sync?customer=${customer}&after=${after}`, cookie)).json();
  let view: StageView = await sent.json();
  while (view.activity === "working" && Date.now() - startedAt < SCENARIO_TIMEOUT_MS) view = await sync(view.cursor);

  const [run] = view.runs;
  const [order] = view.orders;
  const reply = view.chat.at(-1);
  const seconds = ((Date.now() - startedAt) / 1_000).toFixed(1);
  check(`agen menyelesaikan skenario ${FIRST_SCENARIO.number} dalam ${seconds} detik`, run?.status === "completed", run?.error ?? run?.status ?? "run tidak dimulai");
  const models = run?.models ?? [];
  if (isLocal) console.log(`       model yang dipakai: ${models.join(", ")}`);
  else check("agennya memakai AI, bukan naskah (docs/PEMASANGAN.md bagian 4)", models.length > 0 && !models.includes(SCRIPT_MODEL_ID), models.join(", "));
  check(
    "pelanggan menerima total dan tautan bayar",
    order?.status === "awaiting_payment" && reply?.sender === "agent" && reply.text.includes(formatRupiah(order.totalIdr)) && reply.text.includes("Bayar di sini: http"),
    order && `${order.code} ${formatRupiah(order.totalIdr)}`,
  );
  check("Jejak mencatat langkahnya tanpa membuka alamat", (run?.events.length ?? 0) > 5 && !JSON.stringify(run).includes("Jl. Contoh"), `${run?.events.length} kejadian`);

  if (!order?.payUrl?.startsWith("/bayar/")) return; // Tagihan penyedia nyata dibayar di halaman mereka.
  await post("/api/demo/simulate", cookie, new URLSearchParams({ ref: order.payUrl.replace("/bayar/", "") }), "application/x-www-form-urlencoded");
  const paid = (await sync(-1)).orders.find(({ code }) => code === order.code);
  check("tagihan simulasi bisa dilunasi", paid?.status === "paid", paid?.status);
}

const health = await waitUntilReady();
check("pemeriksaan kesehatan", health.status === 200, await health.text());

const home = await get("/");
const homePage = await home.text();
check("halaman depan punya tombol Coba demo", home.status === 200 && homePage.includes('action="/api/demo/start"'));

if (!isLocal) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).slice(0, 7);
  check("footer menampilkan commit yang sama dengan repositori", homePage.includes(commit), commit);
}

const withoutStore = await (await get("/demo")).text();
check("tanpa sesi, tidak ada data toko yang tampil", !PRODUCTS.some(({ name }) => withoutStore.includes(name)));

const first = await visit();
if (first.location !== "/demo") {
  check("tombol Coba demo membuat toko", false, `dialihkan ke ${first.location}`);
} else {
  const missing = [
    ...PRODUCTS.map((product) => product.name),
    ...Object.values(CUSTOMERS).map((customer) => customer.displayName),
    ...ORDERS.map((_, index) => `KTH-${1001 + index}`),
  ].filter((text) => !first.page.includes(text));
  check(`toko demo tampil dari basis data dalam ${first.seconds.toFixed(1)} detik`, first.slug !== undefined, first.slug);
  check("semua produk, pelanggan, dan pesanan tampil", missing.length === 0, missing.join(", "));

  const second = await visit();
  check("pengunjung kedua mendapat toko lain", second.slug !== undefined && second.slug !== first.slug, second.slug);
  await playFirstScenario(first);
}

console.log(failures === 0 ? `Semua lulus di ${site}` : `${failures} pemeriksaan gagal di ${site}`);
process.exitCode = failures === 0 ? 0 : 1;
