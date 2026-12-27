import { expect, it } from "vitest";
import { outboundProblem } from "@/agent/guards/outbound";
import { forOwner } from "@/ui/trace/for-owner";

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
