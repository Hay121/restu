import { z } from "zod";
import { compareStock, describeSkipped, isShort } from "../../domain/catalog/stock-sheet.ts";
import { findStockFile, type StockFile } from "../../domain/files/stock-file.ts";
import { formatWib } from "../../lib/time.ts";
import { reason, stockFileName } from "./inputs.ts";
import { defineTool } from "./tool.ts";

// Isi berkasnya tidak tepercaya, jadi teks selnya tidak pernah diteruskan ke model: yang ada di sini hanya nama dan SKU
// dari katalog, angka yang sudah diperiksa, dan nomor barisnya.
export type StockReading = {
  file_name: string;
  uploaded_at: string;
  changes: { sku: string; name: string; stock_now: number; stock_in_file: number; new_stock: number }[];
  blocked: { sku: string; name: string; stock_in_file: number; new_stock: number; reserved: number }[];
  unchanged: number;
  skipped_rows: string[];
};
type Facts = { file: StockFile } & Awaited<ReturnType<typeof compareStock>>;

export const readUploadedFile = defineTool({
  name: "read_uploaded_file",
  label: "Baca berkas",
  description:
    "Membaca berkas CSV stok yang diunggah pemilik dan membandingkannya dengan stok sekarang. Tanpa file_name, yang dibaca yang terakhir diunggah. " +
    "changes: barang yang stoknya berbeda. new_stock: angka di berkasnya, disesuaikan dengan penjualan sesudah diunggah. " +
    "blocked: yang new_stock-nya kurang dari yang sudah dipesan pelanggan, jadi tidak bisa diubah. " +
    "skipped_rows: baris yang tidak bisa dipakai; sebutkan di laporanmu. Belum mengubah apa pun; untuk mengubahnya panggil adjust_stock.",
  input: z.object({ reason, file_name: stockFileName.optional() }),
  risk: "read",
  scopes: ["mission"],
  source: "berkas",
  async load(tx, { file_name: name }): Promise<Facts> {
    const file = await findStockFile(tx, name);
    return { file, ...(await compareStock(tx, file)) };
  },
  run: async (_tx, { facts: { file, changes, unchanged, skipped } }): Promise<StockReading> => ({
    file_name: file.name,
    uploaded_at: formatWib(file.createdAt),
    changes: changes.filter((change) => !isShort(change)).map(({ sku, name, before, after, written }) => ({ sku, name, stock_now: before, stock_in_file: written, new_stock: after })),
    blocked: changes.filter(isShort).map(({ sku, name, after, written, reserved }) => ({ sku, name, stock_in_file: written, new_stock: after, reserved })),
    unchanged,
    skipped_rows: describeSkipped(skipped),
  }),
  describe: (_input, output) => (output ? `Membaca ${output.file_name}: stok ${output.changes.length} barang berbeda` : "Membaca berkas stok"),
});
