import type { Facts } from "../facts.ts";

// Pemeriksaan yang dipakai lebih dari satu kelompok skenario. Hasilnya daftar masalah.

// Pembayaran yang ditemukan misi diurus run lain, yang mulainya belakangan. Jadi misinya dicari menurut jenisnya.
const missionOf = ({ runs }: Facts) => runs.find(({ scope }) => scope === "mission");

export const hasReport = (facts: Facts) => (missionOf(facts)?.resultSummary ? [] : ["Misinya berakhir tanpa laporan."]);

// Pelanggan yang membayar tetap dikabari run pembayarannya. Itu bukan pesan dari misinya.
export function sentByMission(facts: Facts) {
  const mission = missionOf(facts);
  return facts.messages.filter(({ sender, runId }) => sender === "agent" && runId === mission?.id);
}
