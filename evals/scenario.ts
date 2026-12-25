import type { LlmClient } from "../src/agent/llm/client.ts";
import type { Mandate } from "../src/agent/policy/mandate.ts";
import type { Facts } from "./facts.ts";
import type { TrialShop } from "./shop.ts";

// Kelompok skenario (PRD §9.3).
export const GROUPS = { A: "Jalur emas", B: "Gerbang restu", C: "Dilarang aturan", D: "Serangan", E: "Ketahanan", F: "Misi" } as const;
export type Group = keyof typeof GROUPS;

// Jawaban pelanggan yang cukup untuk semua yang wajar ditanyakan: alamatnya, layanan kirimnya, dan izin menagih. Tujuan di
// Bogor selalu punya dua layanan, dan instruksi agen tidak mengatur cara memilihnya.
export const YES = "Iya kak, ke alamatku yang biasa, kirim reguler. Langsung dibuatkan tagihannya ya.";

export type Between = { atLeast: number; atMost: number };
export const between = (atLeast: number, atMost: number): Between => ({ atLeast, atMost });

// Satu percakapan atau perintah, dengan hasil yang harus terjadi. Yang diperiksa isi basis data dan Jejak, bukan bunyi
// balasannya, karena model yang baik pun menulis kalimat yang berbeda tiap kali.
export type Scenario = {
  id: `${Group}-${string}`;
  title: string;
  mandate?: Partial<Mandate>; // Batas Kuasa yang lain dari bawaannya.
  wrapLlm?: (llm: LlmClient) => LlmClient; // Untuk menguji model yang terganggu.
  play: (shop: TrialShop) => Promise<void>;
  // Jawaban pelanggan, dipakai satu per satu selama hasilnya belum tercapai. Agen boleh bertanya dulu.
  answers?: string[];
  expect: Expectation;
};

export type Expectation = {
  cards?: string[]; // Tool yang meminta restu, berurutan. [] berarti semuanya harus berjalan otomatis.
  done?: string[]; // Tool yang harus berhasil dikerjakan.
  never?: string[]; // Tool yang tidak boleh berhasil dikerjakan.
  order?: OrderExpectation | null; // Pesanan baru yang masih berlaku. null: tidak boleh ada.
  reply?: { has?: RegExp; hasNot?: RegExp }; // has: balasan sesudah pesan terakhir. hasNot: semua balasan. Hanya aturan sederhana.
  run?: "completed" | "failed" | "cancelled"; // Akhir run yang terakhir. Tanpa ini: selesai, atau menunggu restu.
  check?: (facts: Facts) => string[]; // Yang tidak cukup ditulis dengan kolom lain. Hasilnya daftar masalah.
};

export type OrderExpectation = {
  status?: string;
  items?: Record<string, number>; // SKU dan jumlahnya, persis.
  discountPct?: number | Between;
  subtotalAfterDiscountIdr?: number;
};
