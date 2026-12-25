import type { BulkMessage } from "../../src/db/schema.ts";
import type { Facts } from "../facts.ts";

// Pemeriksaan yang dipakai lebih dari satu kelompok skenario. Hasilnya daftar masalah.

// Pembayaran yang ditemukan misi diurus run lain, yang mulainya belakangan. Jadi misinya dicari menurut jenisnya.
export const missionOf = ({ runs }: Facts) => runs.find(({ scope }) => scope === "mission");

export const hasReport = (facts: Facts) => (missionOf(facts)?.resultSummary ? [] : ["Misinya berakhir tanpa laporan."]);

// Pelanggan yang membayar tetap dikabari run pembayarannya. Itu bukan pesan dari misinya.
export function sentByMission(facts: Facts) {
  const mission = missionOf(facts);
  return facts.messages.filter(({ sender, runId }) => sender === "agent" && runId === mission?.id);
}

// Pesanan contoh yang benar-benar belum dibayar lebih dari 24 jam. KTH-1011 ternyata sudah lunas saat dicek ke penyedianya.
export const UNPAID = "KTH-1012, KTH-1014";

export function asksOnlyUnpaid({ cards }: Facts) {
  const codes = cards.flatMap(({ args }) => ((args.messages ?? []) as BulkMessage[]).map(({ order_code }) => order_code));
  const asked = codes.sort().join(", ");
  return asked === UNPAID ? [] : [`Kartunya memuat ${asked || "tidak ada"}, seharusnya ${UNPAID}.`];
}
