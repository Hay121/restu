import { z } from "zod";

// Bagian masukan yang dipakai beberapa tool.

export const reason = z.string().min(1).max(200).describe("Satu kalimat untuk pemilik toko: mengapa langkah ini perlu.");

export const orderCode = z.string().min(1).max(20).describe("Kode pesanan dari hasil tool, misalnya KTH-1016.");

export const postalCode = z.string().regex(/^\d{5}$/).describe("Kode pos tujuan, 5 angka.");

export const item = z.object({
  sku: z.string().min(1).max(40).describe("SKU dari hasil search_products."),
  qty: z.number().int().min(1).max(99),
});
