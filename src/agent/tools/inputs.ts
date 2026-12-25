import { z } from "zod";

// Bagian masukan yang dipakai beberapa tool.

export const reason = z.string().min(1).max(200).describe("Satu kalimat untuk pemilik toko: mengapa langkah ini perlu.");

export const orderCode = z.string().min(1).max(20).describe("Kode pesanan dari hasil tool, misalnya KTH-1016.");

export const stockFileName = z.string().min(1).max(80).describe("Nama berkas dari hasil read_uploaded_file, atau yang disebut pemilik, misalnya stok-januari.csv.");

export const postalCode = z.string().regex(/^\d{5}$/).describe("Kode pos tujuan, 5 angka.");

export const item = z.object({
  sku: z.string().min(1).max(40).describe("SKU dari hasil search_products."),
  qty: z.number().int().min(1).max(99),
});

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
export const days = {
  from_date: day.describe("Hari pertama menurut WIB, misalnya 2026-12-24. Tanpa tanggal berarti hari ini."),
  to_date: day.describe("Hari terakhir menurut WIB, ikut dihitung."),
};
