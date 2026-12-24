// Uji asap: memastikan aplikasi yang sedang berjalan benar-benar bisa dipakai pengunjung.
//   pnpm smoke                       http://localhost:3000
//   pnpm smoke https://alamat-situs  situs yang sudah dipasang; versinya harus sama dengan commit lokal
// Tiap kali jalan membuat dua toko demo, jadi ikut memakai jatah batas laju.
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { CUSTOMERS, ORDERS, PRODUCTS, STORE } from "../src/db/seed/data.ts";

const site = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const isLocal = new URL(site).hostname === "localhost";
const START_TIMEOUT_MS = 20_000;

let failures = 0;
function check(label: string, passed: boolean, detail = "") {
  if (!passed) failures += 1;
  console.log(`${passed ? "lulus" : "GAGAL"}  ${label}${detail && `: ${detail}`}`);
}

const get = (path: string, cookie = "") => fetch(site + path, { headers: { cookie }, redirect: "manual" });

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
    location: response.headers.get("location"),
    seconds: (Date.now() - startedAt) / 1_000,
    page,
    slug: page.match(new RegExp(`${STORE.slugPrefix}-[0-9a-f]{8}`))?.[0],
  };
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
}

console.log(failures === 0 ? `Semua lulus di ${site}` : `${failures} pemeriksaan gagal di ${site}`);
process.exitCode = failures === 0 ? 0 : 1;
