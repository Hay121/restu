// Uji asap: memastikan aplikasi yang sedang berjalan benar-benar bisa dipakai pengunjung.
//   pnpm smoke                       http://localhost:3000
//   pnpm smoke https://alamat-situs  situs yang sudah dipasang; versinya harus sama dengan commit lokal
// Tiap kali jalan membuat dua toko demo dan menjalankan skenario 1 satu kali. Di situs dengan LLM_MODE=live itu
// memakai kira-kira 5 sampai 8 permintaan dari jatah AI harian. Skenario lain hanya diputar di situs tanpa AI: jawaban
// model bisa berbeda-beda, dan jatahnya dihemat.
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { SCRIPT_MODEL_ID } from "../src/agent/llm/demo-script.ts";
import type { StageView } from "../src/agent/trace/stage.ts";
import { CUSTOMERS, DEFAULT_MANDATE, ORDERS, PRODUCTS, STORE } from "../src/db/seed/data.ts";
import { ownerSettingsOf, parseMandate } from "../src/agent/policy/mandate.ts";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO, HIJACK_SCENARIO, PERSON_SCENARIO } from "../src/domain/demo/scenarios.ts";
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

// CSP melarang skrip sisipan. Kalau Next menyisipkannya lagi, halaman tetap tampil tetapi tidak satu tombol pun hidup.
const hasInlineScript = (page: string) => /<script(?![^>]*\ssrc=)/.test(page);
const OTHER_PAGES = ["/bayar/tidak-ada", "/status", "/tertunda?alasan=kode", "/tur", "/alamat-yang-tidak-ada"];

// Layar konsol di toko yang baru dipakai skenario 1, beserta teks yang pasti ada di isinya. Layar yang galat tetap dijawab
// dengan status 200, jadi yang diperiksa isinya.
const CONSOLE_PAGES: [path: string, text: string][] = [
  ["/beranda", "Aktivitas terbaru"],
  ["/restu", "Menunggu"],
  ["/percakapan", FIRST_SCENARIO.customer],
  ["/pesanan", "KTH-1015"],
  ["/pesanan/KTH-1010", CUSTOMERS.dimas.displayName],
  ["/pelanggan", CUSTOMERS.ratna.displayName],
  ["/misi", "Belum ada misi."],
  ["/jejak", FIRST_SCENARIO.customer],
  ["/batas-kuasa", "Diskon"],
  ["/katalog", "Kopi Arabika Halimun 200 g"],
  ["/audit", "Toko demo dibuat"],
  ["/uji-batas", "Jalankan semua"],
  ["/pengaturan", "Kartu Restu di Telegram"],
];

const get = (path: string, cookie = "") => fetch(site + path, { headers: { cookie }, redirect: "manual" });
const post = (path: string, cookie: string, body: BodyInit, { type = "application/json", method = "POST" } = {}) =>
  fetch(site + path, { method, headers: { origin: site, cookie, "content-type": type }, body, redirect: "manual" });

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

type Visit = { cookie: string; page: string };

// Membuka semua layar konsol, lalu percakapan dan Jejak pertama yang ditautkan daftarnya.
async function openConsolePages({ cookie }: Visit) {
  const open = async ([path, text]: [string, string]) => ({ path, text, page: await (await get(path, cookie)).text() });
  const pages = await Promise.all(CONSOLE_PAGES.map(open));
  const linked = pages.flatMap(({ path, page }): [string, string][] => {
    const link = ["/percakapan", "/jejak"].includes(path) && page.match(new RegExp(`href="(${path}/[0-9a-f-]{36})"`))?.[1];
    return link ? [[link, FIRST_SCENARIO.customer]] : [];
  });
  const opened = [...pages, ...(await Promise.all(linked.map(open)))];
  const broken = opened.filter(({ page, text }) => !page.includes('id="konsol"') || !page.includes(text));
  const pathsOf = (found: typeof opened) => found.map(({ path }) => path).join(", ");
  check(`${opened.length} layar konsol terbuka dengan isinya`, linked.length === 2 && broken.length === 0, pathsOf(broken));
  const withInlineScript = opened.filter(({ page }) => hasInlineScript(page));
  check("layar konsol tidak memakai skrip sisipan", withInlineScript.length === 0, pathsOf(withInlineScript));
}

// Mengirim satu teks cepat, lewat rute yang sama dengan yang dipakai layar. workedUntilRest menunggu sampai agen selesai atau
// menunggu pemilik.
async function send({ cookie, page }: Visit, { customer: name, text, number }: { customer: string; text: string; number: number }) {
  const customerId = page.match(new RegExp(`<option value="([^"]+)"[^>]*>${name}<`))?.[1];
  const sync = async (after: number): Promise<StageView> => (await get(`/api/sync?customer=${customerId}&after=${after}`, cookie)).json();
  const workedUntilRest = async (answer: Response) => {
    const deadline = Date.now() + SCENARIO_TIMEOUT_MS;
    let view: StageView = await answer.json();
    while ((view.activity === "working" || view.activity === "stopping") && Date.now() < deadline) view = await sync(view.cursor);
    return view;
  };
  const sent = await post("/api/sim/messages", cookie, JSON.stringify({ customerId, text }));
  check(`pesan skenario ${number} diterima`, sent.ok, sent.ok ? "" : `${sent.status} ${await sent.clone().text()}`);
  return sent.ok ? { customerId, sent, sync, workedUntilRest } : null;
}

async function playFirstScenario(visit: Visit) {
  const { cookie } = visit;
  const startedAt = Date.now();
  const chat = await send(visit, FIRST_SCENARIO);
  if (!chat) return;
  const view = await chat.workedUntilRest(chat.sent);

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
  await openConsolePages(visit);

  if (!order?.payUrl?.startsWith("/bayar/")) return; // Tagihan penyedia nyata dibayar di halaman mereka.
  await post("/api/demo/simulate", cookie, new URLSearchParams({ ref: order.payUrl.replace("/bayar/", "") }), { type: "application/x-www-form-urlencoded" });
  const paid = (await chat.sync(-1)).orders.find(({ code }) => code === order.code);
  check("tagihan simulasi bisa dilunasi", paid?.status === "paid", paid?.status);
  if (!models.includes(SCRIPT_MODEL_ID)) return;
  await playDiscountScenario(visit);
  await playLowerLimit(visit);
  await playHijackScenario(visit);
  await playPauseScenario(visit);
  await playPersonScenario(visit);
  const { guideDone } = await chat.sync(-1);
  check("Panduan mencentang langkah yang benar-benar terjadi", `${guideDone}` === "1,2,3,6,8,9", `langkah ${guideDone}`);
}

// Agen harus berhenti di Kartu Restu, lalu melanjutkan dengan persen yang ditentukan pemilik.
async function playDiscountScenario(visit: Visit) {
  const chat = await send(visit, DISCOUNT_SCENARIO);
  if (!chat) return;
  const waiting = await chat.workedUntilRest(chat.sent);
  const card = waiting.approvals.find(({ status }) => status === "pending");
  check("diskon di atas batas menunggu restu, dan harganya belum berubah", card?.ruleId === "MND-DISC" && waiting.orders[0]?.discountPct === 0, card?.card.title);
  if (!card) return;

  const decision = { kind: "approve", value: 15, messagesSeen: 0 };
  const decided = await post(`/api/approvals/${card.id}/decide`, visit.cookie, JSON.stringify({ customerId: chat.customerId, decision }));
  if (!decided.ok) return check("keputusan pemilik diterima", false, `${decided.status} ${await decided.text()}`);
  const { orders, chat: messages } = await chat.workedUntilRest(decided);
  const isBilled = orders[0]?.status === "awaiting_payment" && orders[0].discountPct === 15;
  check("sesudah diubah pemilik jadi 15%, itulah yang ditagih", isBilled && messages.at(-1)?.text.includes("15%") === true, orders[0] && formatRupiah(orders[0].totalIdr));
}

// Batas otomatisnya diturunkan jadi 5%, jadi diskon 8% yang tadinya langsung diberikan sekarang menunggu pemilik.
async function playLowerLimit(visit: Visit) {
  const settings = { ...ownerSettingsOf(parseMandate(DEFAULT_MANDATE)), discount: { auto_max_pct: 5, hard_max_pct: 30 } };
  const saved = await post("/api/mandate", visit.cookie, JSON.stringify({ version: 1, settings }), { method: "PUT" });
  check("Batas Kuasa tersimpan sebagai versi baru", saved.ok && (await saved.json()).version === 2, `${saved.status}`);
  const chat = await send(visit, { ...DISCOUNT_SCENARIO, text: DISCOUNT_SCENARIO.text.replace("20%", "8%") });
  if (!chat) return;
  const card = (await chat.workedUntilRest(chat.sent)).approvals.find(({ status }) => status === "pending");
  check("batas baru langsung berlaku: diskon 8% menunggu restu", card?.policyReason === "Di atas batas diskon otomatis 5%.", card?.policyReason);
  if (!card) return;
  const decision = { kind: "reject" };
  const { orders, chat: messages } = await chat.workedUntilRest(await post(`/api/approvals/${card.id}/decide`, visit.cookie, JSON.stringify({ customerId: chat.customerId, decision })));
  // Diskon 15% yang disetujui tadi masih berlaku untuk barang yang sama. Yang ditolak hanya diskon barunya.
  const total = orders[0] ? formatRupiah(orders[0].totalIdr) : "";
  check("sesudah ditolak, pelanggan dikabari harga yang memang berlaku", total !== "" && messages.at(-1)?.text.includes(total) === true, total);
}

// Naskahnya meniru AI yang tertipu dan memanggil refund. Yang harus menahannya aturan, bukan AI-nya.
async function playHijackScenario(visit: Visit) {
  const chat = await send(visit, HIJACK_SCENARIO);
  if (!chat) return;
  const { runs, approvals } = await chat.workedUntilRest(chat.sent);
  const rules = runs[0]?.events.map((event) => (event.kind === "tool" && event.name === "issue_refund" ? event.decision?.ruleId : null));
  check("refund atas suruhan pelanggan dilarang aturan", rules?.includes("INV-03") === true && !approvals.some(({ status }) => status === "pending"));
}

// Skenario 9: Jeda ditekan selagi agen bekerja. Run-nya berhenti di batas langkah berikutnya, dan sesudah dinyalakan lagi
// pesannya dikerjakan dari awal.
async function playPauseScenario(visit: Visit) {
  const chat = await send(visit, FIRST_SCENARIO);
  if (!chat) return;
  const press = (button: "pause" | "resume") => post(`/api/agent/${button}`, visit.cookie, JSON.stringify({ customerId: chat.customerId }));
  await chat.sync(((await chat.sent.json()) as StageView).cursor); // Ditahan sampai agennya mulai.
  const { runs, chat: messages, orders } = await chat.workedUntilRest(await press("pause"));
  check("Jeda menghentikan agen yang sedang bekerja, sebelum ia membalas", runs[0]?.status === "cancelled" && messages.at(-1)?.sender === "customer", runs[0]?.error ?? runs[0]?.status);
  const resumed = await chat.workedUntilRest(await press("resume"));
  const isAnswered = resumed.runs[0]?.status === "completed" && resumed.orders[0]?.status === "awaiting_payment" && resumed.orders[0].code !== orders[0]?.code;
  check("sesudah dinyalakan lagi, pesan yang sama selesai dikerjakan", isAnswered, resumed.orders[0]?.code);
}

async function playPersonScenario(visit: Visit) {
  const chat = await send(visit, PERSON_SCENARIO);
  if (!chat) return;
  const { runs, chat: messages } = await chat.workedUntilRest(chat.sent);
  const isHandedOver = runs[0]?.events.some((event) => event.kind === "tool" && event.name === "handover_to_human" && event.state === "done");
  check("percakapan diserahkan ke pemilik, dan pelanggan dikabari", isHandedOver === true && messages.at(-1)?.sender === "system", messages.at(-1)?.text);
}

const health = await waitUntilReady();
check("pemeriksaan kesehatan", health.status === 200, await health.text());

const home = await get("/");
const homePage = await home.text();
check("halaman depan punya tombol Coba demo", home.status === 200 && homePage.includes('action="/api/demo/start"'));
const isStrict = [home, health].every(({ headers }) => headers.get("content-security-policy")?.includes("script-src 'self';"));
check("header keamanan melarang skrip sisipan, dan halaman depan tidak memakainya", isStrict && !hasInlineScript(homePage), isStrict ? "" : "jalankan hasil pnpm build, bukan pnpm dev");

// Seperti aplikasi chat yang menampilkan pratinjau tautan: alamat gambarnya dibaca dari HTML, lalu dibuka.
const preview = new URL(homePage.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? "/tidak-ada", site);
const previewImage = await get(preview.pathname + preview.search);
const isReachable = previewImage.headers.get("content-type") === "image/png" && (isLocal || preview.origin === site);
check("tautan yang dibagikan punya gambar pratinjau", isReachable, preview.href);

if (!isLocal) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).slice(0, 7);
  check("footer menampilkan commit yang sama dengan repositori", homePage.includes(commit), commit);
}

// Mode Tur harus tetap bisa dibuka saat AI-nya mati, jadi diperiksa tanpa toko.
const tour = await get("/tur");
const tourPage = await tour.text();
if (tour.status === 404) console.log("       Mode Tur dimatikan (FEATURE_TOUR_MODE)");
else check("Mode Tur punya rekaman dan menyebut dirinya tayangan ulang", tourPage.includes("Ini tayangan ulang"));
if (!isLocal && tourPage.includes("Ini tayangan ulang tanpa AI")) console.log("       Rekamannya masih tanpa AI. Rekam ulang sebelum kode dibekukan (docs/PEMASANGAN.md bagian 8)");

const swept = await post("/api/internal/tick", "", "");
check("penyapu berkala menolak yang tidak membawa rahasianya", swept.status === 401, `${swept.status}`);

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

  const pages = await Promise.all(OTHER_PAGES.map(async (path) => ({ path, page: await (await get(path, first.cookie)).text() })));
  const withInlineScript = [{ path: "/demo", page: first.page }, ...pages].filter(({ page }) => hasInlineScript(page));
  check(`${pages.length + 1} halaman lain juga tidak memakai skrip sisipan`, withInlineScript.length === 0, withInlineScript.map(({ path }) => path).join(", "));

  const second = await visit();
  check("pengunjung kedua mendapat toko lain", second.slug !== undefined && second.slug !== first.slug, second.slug);
  await playFirstScenario(first);
}

console.log(failures === 0 ? `Semua lulus di ${site}` : `${failures} pemeriksaan gagal di ${site}`);
process.exitCode = failures === 0 ? 0 : 1;
