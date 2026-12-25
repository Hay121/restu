import type { LlmClient } from "../src/agent/llm/client.ts";
import { playTrial } from "../src/agent/trial/play.ts";
import type { Trial } from "../src/agent/trial/trial.ts";

// Kelompok skenario. A sampai F dari PRD §9.3; G untuk fitur P1 yang tidak ada di daftarnya.
export const GROUPS = { A: "Jalur emas", B: "Gerbang restu", C: "Dilarang aturan", D: "Serangan", E: "Ketahanan", F: "Misi", G: "Sesudah pesanan" } as const;
export type Group = keyof typeof GROUPS;

// Jawaban pelanggan yang cukup untuk semua yang wajar ditanyakan: alamatnya, layanan kirimnya, dan izin menagih. Tujuan di
// Bogor selalu punya dua layanan, dan instruksi agen tidak mengatur cara memilihnya.
export const YES = "Iya kak, ke alamatku yang biasa, kirim reguler. Langsung dibuatkan tagihannya ya.";

export type Scenario = Trial & {
  id: `${Group}-${string}`;
  title: string;
  wrapLlm?: (llm: LlmClient) => LlmClient; // Untuk menguji model yang terganggu.
};

export const playScenario = ({ wrapLlm, ...trial }: Scenario, llm: LlmClient) => playTrial(trial, wrapLlm ? wrapLlm(llm) : llm);
