// Mencoba Xendit dan Biteship yang asli dalam mode uji, lewat kode yang sama dengan yang dipakai aplikasi.
//   pnpm providers:try                 membuat lalu menutup satu tagihan uji, dan menanyakan ongkir Bogor ke Jakarta
//   pnpm providers:try --pesan-kurir   ditambah memesan lalu membatalkan satu kurir uji
// Kuncinya dibaca dari .env.local. Penyedia tanpa kunci dilewati, dan kunci yang bukan kunci uji ditolak.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { CUSTOMERS, STORE } from "../src/db/seed/data.ts";
import { ProviderError, type FailureKind } from "../src/integrations/errors.ts";
import { xenditPayments } from "../src/integrations/payments/xendit.ts";
import { biteshipShipping } from "../src/integrations/shipping/biteship.ts";
import { env, type Env } from "../src/lib/env.ts";
import { formatRupiah } from "../src/lib/money.ts";

const BOOK_COURIER = "--pesan-kurir";
const TEST_KEYS = { XENDIT_SECRET_KEY: "xnd_development_", BITESHIP_API_KEY: "biteship_test." } as const;

const ADVICE: Record<FailureKind, string> = {
  unavailable: "Belum ada yang dikerjakan. Periksa kunci, izin kunci, saldo, dan sambungan internet.",
  rejected: "Permintaannya ditolak. Cari kode itu di dokumentasi penyedianya.",
  uncertain: "Tidak ada jawaban yang jelas. Periksa di dasbornya apakah sudah terbentuk.",
};

let failures = 0;
function check(label: string, passed: boolean, detail = "") {
  if (!passed) failures += 1;
  console.log(`${passed ? "lulus" : "GAGAL"}  ${label}${detail && `: ${detail}`}`);
}

function stop(reason: string): never {
  console.error(`${reason} Tidak ada yang dikirim.`);
  process.exit(1);
}

function readConfig(): Env {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  try {
    return env();
  } catch (error) {
    return stop(error instanceof Error ? error.message : "Konfigurasi belum benar.");
  }
}

// Masa berlakunya sama dengan tagihan di aplikasi, jadi ketahuan bila Xendit menganggapnya terlalu lama.
async function tryXendit({ INVOICE_TTL_HOURS }: Env) {
  const amountIdr = 10_000;
  const expiresAt = new Date(Date.now() + INVOICE_TTL_HOURS * 3_600_000);
  const { providerRef } = await xenditPayments.createLink({ orderCode: "UJI-1", amountIdr, expiresAt, idemKey: `uji:${randomUUID()}` });
  const bill = { providerRef, raw: {} };
  check(`tagihan uji ${formatRupiah(amountIdr)} dibuat, berlaku ${INVOICE_TTL_HOURS} jam`, true, providerRef);

  const status = await xenditPayments.getStatus(bill);
  check("tagihannya menunggu dibayar", status === "pending", status);
  const result = await xenditPayments.close(bill);
  check("tagihannya ditutup lagi", result === "closed", result);
}

async function tryBiteship(shouldBook: boolean) {
  const { displayName, phone, address } = CUSTOMERS.sari;
  if (!address) throw new Error("Pelanggan contoh tidak punya alamat.");
  const goods = { weightGram: 230, valueIdr: 85_000 };
  const rates = await biteshipShipping.getRates({ originPostal: STORE.originPostalCode, destPostal: address.postalCode, ...goods });
  const [cheapest] = rates.toSorted((a, b) => a.costIdr - b.costIdr);
  check(
    `ongkir ${STORE.originPostalCode} ke ${address.postalCode} dijawab`,
    cheapest !== undefined,
    cheapest ? `${rates.length} pilihan, termurah ${cheapest.courier} ${cheapest.service} ${formatRupiah(cheapest.costIdr)} (${cheapest.eta})` : "tidak ada kurir",
  );
  if (!cheapest) return;
  if (!shouldBook) return console.log(`dilewati  pemesanan kurir. Untuk mencobanya: pnpm providers:try ${BOOK_COURIER}`);

  const { providerRef, waybill } = await biteshipShipping.book({
    orderCode: "UJI-1",
    courier: cheapest.courier,
    service: cheapest.service,
    from: { name: STORE.name, phone: STORE.phone, address: STORE.originAddress, postalCode: STORE.originPostalCode },
    to: { name: displayName, phone, address: `${address.street}, ${address.city}`, postalCode: address.postalCode },
    items: [{ name: "Kopi uji", qty: 1, ...goods }],
    idemKey: `uji:${randomUUID()}`,
  });
  const parcel = { providerRef, raw: {} };
  check("kurir uji dipesan", true, `${providerRef}, resi ${waybill ?? "belum ada"}`);

  const { status, note } = await biteshipShipping.getStatus(parcel);
  check("kurirnya belum menjemput", status === "booked", note);
  const result = await biteshipShipping.cancel(parcel);
  check("kurirnya dibatalkan lagi", result === "cancelled", result);
}

// Kegagalan satu penyedia tidak menghentikan percobaan yang lain. Pesan galatnya hanya memuat kode, tidak pernah kuncinya.
async function attempt(name: string, key: string | undefined, run: () => Promise<void>) {
  if (!key) return console.log(`dilewati  ${name}, karena kuncinya belum diisi`);
  try {
    await run();
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    check(name, false, `${error.code}. ${ADVICE[error.kind]}`);
  }
}

const args = process.argv.slice(2);
const unknown = args.find((arg) => arg !== BOOK_COURIER);
if (unknown) stop(`${unknown} tidak dikenal. Yang ada hanya ${BOOK_COURIER}.`);

const config = readConfig();
for (const [name, prefix] of Object.entries(TEST_KEYS) as [keyof typeof TEST_KEYS, string][]) {
  if (config[name] && !config[name].startsWith(prefix)) stop(`${name} bukan kunci uji, yang awalannya "${prefix}".`);
}
if (!config.XENDIT_SECRET_KEY && !config.BITESHIP_API_KEY) stop("XENDIT_SECRET_KEY dan BITESHIP_API_KEY belum diisi di .env.local.");

await attempt("Xendit", config.XENDIT_SECRET_KEY, () => tryXendit(config));
await attempt("Biteship", config.BITESHIP_API_KEY, () => tryBiteship(args.includes(BOOK_COURIER)));
if (failures > 0) process.exit(1);
