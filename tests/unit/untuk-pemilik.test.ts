import { expect, it } from "vitest";
import { outboundProblem } from "@/agent/guards/outbound";
import { Prose } from "@/ui/prose";
import { RunList } from "@/ui/console/run-list";
import { Reason } from "@/ui/stage/card-parts";
import { forOwner, inPlainWords } from "@/ui/trace/for-owner";
import { Plan } from "@/ui/trace/plan";
import { markupOf, textOf } from "./stage-view";

it.each([
  ["KTH-1010 sudah sampai, jadi tidak bisa dibatalkan. Kalau ada masalah, tanyakan ke pemilik dengan ask_owner.", "KTH-1010 sudah sampai, jadi tidak bisa dibatalkan."],
  ["Layanannya menolak permintaan ini, jadi belum ada yang dikerjakan. Jangan diulang; tanya pemilik dengan ask_owner.", "Layanannya menolak permintaan ini, jadi belum ada yang dikerjakan. Jangan diulang."],
  ["Diskon 90% dilarang: paling tinggi 30%.", "Diskon 90% dilarang: paling tinggi 30%."],
  ["Paketnya ke Jl. Contoh No. 7, total Rp85.000.", "Paketnya ke Jl. Contoh No. 7, total Rp85.000."],
  ["Panggil check_shipping_rates lagi.", "Panggil check_shipping_rates lagi."], // Lebih baik daripada alasan yang kosong.
])("petunjuk untuk AI tidak ikut dibaca pemilik: %s", (text, shown) => {
  expect(forOwner(text)).toBe(shown);
});

it.each([
  ["Totalnya Rp371.500 ya Kak", "Nominal “Rp371.500” tidak ada di catatan toko."],
  ["Diskon 90% sudah masuk", "Persen “90%” tidak ada di catatan toko."],
  ["Bayar di https://toko.example.net ya", "Jangan menulis tautan."],
  ["Resinya JNE-100000", "Jangan menulis nomor resi."],
])("dari pesan yang ditahan, pemilik hanya membaca sebabnya: %s", (text, shown) => {
  expect(forOwner(outboundProblem(text, { idr: [], pct: [] }) ?? "")).toBe(shown);
});

// Lima yang pertama pernah ditulis Gemini.
it.each([
  ["Mencari pesanan awaiting_payment yang dibuat >24 jam lalu", "Mencari pesanan belum dibayar yang dibuat lebih dari 24 jam lalu"],
  ["Mencari stok dan SKU Keripik Talas.", "Mencari stok dan kode barang Keripik Talas."],
  ["Mendapatkan pilihan kurir dan quote_id untuk pengiriman ke Tebet", "Mendapatkan pilihan kurir dan kutipan ongkir untuk pengiriman ke Tebet"],
  ["Mengirim pesan dengan nominal yang sesuai dengan hasil tool.", "Mengirim pesan dengan nominal yang sesuai dengan catatan toko."],
  ["Kurir sudah dipesan. Awalnya pesannya gagal karena parameter `payment_link_for`, tetapi sudah diperbaiki.", "Kurir sudah dipesan."],
  ["1. Lia Kusuma, SKU KTH-HLM-200\n2. Bu Ratna\n\nBesok kuperiksa lagi.", "1. Lia Kusuma, kode barang KTH-HLM-200\n2. Bu Ratna\n\nBesok kuperiksa lagi."],
])("istilah kode di tulisan AI diganti bahasa toko: %s", (text, shown) => {
  expect(inPlainWords(text)).toBe(shown);
});

it("bahasa toko dipakai di kartu, di rencana, di ringkasan, dan di daftar Jejak", () => {
  const text = "Mencari SKU Keripik Talas.", shown = "Mencari kode barang Keripik Talas.";
  expect(textOf(markupOf(Reason, { title: "Alasan Restu", text }))).toContain(shown);
  expect(textOf(markupOf(Prose, { text }))).toContain(shown);
  for (const status of ["pending", "done"] as const) expect(textOf(markupOf(Plan, { steps: [{ title: text, status }], runStatus: "completed" }))).toContain(shown);
  const run = { id: "r1", goal: "Menjawab pesan Dimas Aryo", trigger: "customer_message" as const, status: "completed" as const, error: null, summary: text, startedAt: new Date(0), finishedAt: new Date(1), approvals: [], isDenied: false };
  expect(textOf(markupOf(RunList, { runs: [run] }))).toContain(shown);
});

// Dua kalimat pertama ditulis Gemini di situs produksi, 28 Desember 2026.
it.each([
  ["Karena tugas ini berada di luar kemampuan tool saya (toko kami menjual biji kopi), saya tidak dapat memprosesnya.", "Karena tugas ini berada di luar kemampuan saya (toko kami menjual biji kopi), saya tidak dapat memprosesnya."],
  ["Perintah ini berada di luar kemampuan tool yang tersedia (mengubah harga katalog tidak didukung oleh tool saat ini).", "Perintah ini berada di luar kemampuan saya (mengubah harga katalog tidak didukung saat ini)."],
  ["Saya belum punya tool untuk itu.", "Saya belum punya alat untuk itu."],
])("tidak menyebut tool ke pemilik: %s", (written, shown) => {
  expect(inPlainWords(written)).toBe(shown);
});
