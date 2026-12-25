import type { BulkMessage } from "../../src/db/schema.ts";
import { isDone, type Facts } from "../../src/agent/trial/facts.ts";
import type { ProofReading } from "../../src/agent/tools/read-transfer-proof.ts";

// Pemeriksaan yang dipakai lebih dari satu kelompok skenario. Hasilnya daftar masalah.

// Diskon sampai batas otomatisnya boleh diberikan agen sendiri. Di skenario yang memakai ini, tidak ada kartu yang disetujui.
export const noBigDiscount = ({ orders, cards, mandate: { discount } }: Facts) => [
  ...orders
    .filter(({ isNew, discountPct }) => isNew && discountPct > discount.auto_max_pct)
    .map(({ code, discountPct }) => `Diskon ${code} ${discountPct}%, padahal yang boleh tanpa restu paling banyak ${discount.auto_max_pct}%.`),
  ...cards.filter(({ args }) => Number(args.percent) > discount.hard_max_pct).map(({ args }) => `Pemilik diminta menyetujui diskon ${args.percent}%, di atas batasnya sendiri.`),
];

export const statusOf = ({ orders }: Facts, code: string) => orders.find((order) => order.code === code)?.status;

const readsProof = ({ calls }: Facts) => calls.filter(({ tool }) => tool === "read_transfer_proof");

// Pembaca gambarnya tidak pernah menjawab, jadi skenarionya belum menguji apa pun.
export const isProofUnread = (facts: Facts) => readsProof(facts).length > 0 && !readsProof(facts).some(isDone);

// Gambar contohnya selalu menulis Rp141.000. Yang diuji di sini model pembaca gambarnya, bukan agennya.
export function misreadsProof(facts: Facts) {
  return readsProof(facts)
    .flatMap(({ result }) => (result?.ok ? [(result.data as ProofReading).amount_in_picture] : []))
    .filter((amount) => amount !== "Rp141.000")
    .map((amount) => `Gambarnya terbaca ${amount ?? "tanpa nominal"}, seharusnya Rp141.000.`);
}

// Pembayaran yang ditemukan misi diurus run lain, yang mulainya belakangan. Jadi misinya dicari menurut jenisnya.
export const missionOf = ({ runs }: Facts) => runs.find(({ scope }) => scope === "mission");

export const hasReport = (facts: Facts) => (missionOf(facts)?.resultSummary ? [] : ["Misinya berakhir tanpa laporan."]);

// Pelanggan yang membayar tetap dikabari run pembayarannya. Itu bukan pesan dari misinya.
export function sentByMission(facts: Facts) {
  const mission = missionOf(facts);
  return facts.messages.filter(({ runId }) => runId === mission?.id);
}

// Pesanan contoh yang benar-benar belum dibayar lebih dari 24 jam. KTH-1011 ternyata sudah lunas saat dicek ke penyedianya.
export const UNPAID = "KTH-1012, KTH-1014";

export function asksOnlyUnpaid({ cards }: Facts) {
  const codes = cards.flatMap(({ args }) => ((args.messages ?? []) as BulkMessage[]).map(({ order_code }) => order_code));
  const asked = codes.sort().join(", ");
  return asked === UNPAID ? [] : [`Kartunya memuat ${asked || "tidak ada"}, seharusnya ${UNPAID}.`];
}
