import type { z } from "zod";
import type { ApprovalCard } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import type { OrderReach } from "../../domain/orders/find.ts";
import type { Figures } from "../guards/outbound.ts";
import type { Usage } from "../policy/breaker.ts";
import type { Decision } from "../policy/decision.ts";
import type { RunScope, ToolRisk } from "../policy/engine.ts";
import type { Mandate } from "../policy/mandate.ts";

// Diisi server dari baris run. Model tidak bisa mengisi atau mengubahnya, jadi tool selalu tahu
// pelanggan mana yang sedang dilayani tanpa percaya pada ucapan model (INV-06, INV-08).
export type RunContext = {
  tenantId: string;
  runId: string;
  serving: { conversationId: string; customerId: string } | null; // null untuk misi: tidak ada satu pelanggan yang dilayani.
  orderId: string | null; // Hanya untuk run peristiwa: satu-satunya pesanan yang boleh ia sentuh.
  isFollowUp: boolean; // Dimulai jadwalnya sendiri, jadi pelanggannya tidak sedang menunggu jawaban.
  originPostal: string;
  mandate: Mandate;
  knownFigures: Figures; // Nominal dan persen yang pernah diberikan server ke model di run ini.
  unpaidOrders: string[]; // Kode pesanan yang menurut bacaan terakhir model belum dibayar.
  unsettledSince: Date; // Kapan pertanyaan pelanggan yang belum tuntas mulai dibaca agen.
  approvalId: string | null; // Terisi bila aksinya sudah direstui pemilik.
  approvedCard: ApprovalCard | null; // Kartu yang ia baca saat merestuinya.
  now: Date;
};

// Pesanan yang boleh dilihat run ini (INV-06).
export function reachOf({ serving, orderId }: Pick<RunContext, "serving" | "orderId">): OrderReach {
  if (orderId) return { orderId };
  return serving ? { customerId: serving.customerId } : "whole_store";
}

// Pelanggan yang sedang dilayani, untuk tool yang cakupannya tidak memuat misi.
export function servedBy({ serving }: Pick<RunContext, "serving">) {
  if (!serving) throw new Error("Tool ini hanya untuk run yang melayani satu pelanggan.");
  return serving;
}

export type ToolResult =
  | { ok: true; data: unknown; note?: string }
  | { ok: false; error: { code: string; message: string; retryable: boolean } };

// Bagian Kartu Restu yang ditulis tool. Kutipan chat dan riwayat pelanggannya ditambahkan sistem.
export type ToolCard = Omit<ApprovalCard, "quote">;

type Call<Input, Facts> = { input: Input; facts: Facts; ctx: RunContext };

// Satu tool dikerjakan dalam urutan load, lookUp, rule, callOut, run. Yang tidak diperlukan tidak ditulis.
export type ToolDefinition<Input, Facts, External, Output> = {
  name: string;
  label: string; // Judul di Jejak.
  description: string; // Dibaca model: kapan dipakai dan kapan tidak.
  input: z.ZodType<Input>;
  ownerInput?: z.ZodType<Input>; // Bila pemilik boleh mengisi sesuatu yang tidak boleh diisi model.
  risk: ToolRisk;
  scopes: RunScope[];
  source: "basis data" | "kurir" | "pembayaran" | "pesan" | "gambar" | "berkas"; // Lencana di Jejak: ke mana tool ini bekerja.
  // Fakta dari basis data. Tidak mengubah apa pun.
  load?: (tx: Tx, input: Input, ctx: RunContext) => Promise<Facts>;
  // Fakta yang baru diketahui sesudah bertanya ke layanan luar, misalnya ongkir hari ini. Juga tidak mengubah apa pun.
  lookUp?: (call: Call<Input, Facts>) => Promise<Facts>;
  // Invarian dan aturan mandat. Fungsi murni. Tanpa ini yang berlaku hanya cakupan, status, dan tingkat otonomi.
  rule?: (call: Call<Input, Facts>) => Decision;
  // Hanya untuk aksi yang dibatasi sekring: pemakaiannya bila aksi ini jadi dikerjakan.
  usage?: (tx: Tx, call: Call<Input, Facts>) => Promise<Usage>;
  // Yang dibaca pemilik sebelum memutuskan. Wajib untuk semua aksi, karena di tingkat Pantau semuanya perlu restu.
  // Dihitung lagi sesudah disetujui: bila impact-nya sudah berbeda, aksinya tidak dikerjakan.
  card?: (call: Call<Input, Facts>) => ToolCard;
  // Panggilan ke layanan luar, di luar transaksi.
  callOut?: (call: Call<Input, Facts>) => Promise<External>;
  // Perubahan data dan hasil untuk model. Satu transaksi dengan catatan langkahnya.
  run: (tx: Tx, call: Call<Input, Facts> & { external: External }) => Promise<Output>;
  // Kalimat untuk pemilik di Jejak. output kosong bila tool belum atau tidak berhasil dikerjakan.
  describe: (input: Input, output: Output | null) => string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tiap tool punya tipenya sendiri, dan daftar bersamanya tidak bisa menyebut semuanya.
export type Tool = ToolDefinition<any, any, any, any>;

// Di sinilah tipe tiap tool diperiksa: fakta dari load, jawaban callOut, dan hasil run harus cocok satu sama lain.
export const defineTool = <Input, Output, Facts = null, External = null>(tool: ToolDefinition<Input, Facts, External, Output>): Tool => tool;
