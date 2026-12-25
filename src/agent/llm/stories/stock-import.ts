import type { StockResult } from "../../tools/adjust-stock.ts";
import type { StockReading } from "../../tools/read-uploaded-file.ts";
import type { ScriptedTurn } from "../fake.ts";
import { call, plan, type Progress } from "./story.ts";

const COMPARE = "Bandingkan berkasnya dengan katalog";
const UPDATE = "Perbarui stok yang berbeda";
const STEPS = [COMPARE, UPDATE, "Laporkan hasilnya"];
const MENTIONED = 3; // Barang yang disebut di laporannya. Sisanya terbaca di kartunya.

// Misi impor stok. Yang belum ada berkasnya dan yang isinya sudah sama berhenti tanpa meminta restu.
export function importStock({ last, failed, isRejected, isPlanDone }: Progress): ScriptedTurn {
  const file = last<StockReading>("read_uploaded_file");
  if (!file && !failed.includes("read_uploaded_file")) return { calls: [plan(STEPS, 0), call("read_uploaded_file", "Angkanya harus dari berkasmu.")] };

  const result = last<StockResult>("adjust_stock");
  const isRefused = failed.includes("adjust_stock");
  if (file && file.changes.length > 0 && !result && !isRefused) {
    const skipped = file.blocked.map(({ sku }) => sku);
    const args = { file_name: file.file_name, ...(skipped.length > 0 && { skip_skus: skipped }) };
    return { calls: [plan(STEPS, 1), call("adjust_stock", "Isi berkasmu berbeda dengan stok di katalog.", args)] };
  }
  if (!isPlanDone) return { calls: [plan(STEPS, STEPS.length, { failed: [...(file ? [] : [COMPARE]), ...(isRefused ? [UPDATE] : [])], skipped: result ? [] : [UPDATE] })] };

  if (!file) return { text: "Belum ada berkas stok yang bisa kubaca. Unggah CSV-nya di halaman Katalog, lalu kirim lagi perintah ini." };
  if (isRejected("adjust_stock")) return { text: "Stoknya tidak kuubah, sesuai keputusanmu." };
  if (isRefused) return { text: "Stoknya belum kuperbarui, karena sudah berubah sejak kartunya dibuat. Kirim lagi perintahnya supaya angkanya dihitung ulang." };
  const nothing = file.unchanged > 0 && file.blocked.length === 0 ? `Stok di katalog sudah sama dengan ${file.file_name}, jadi tidak ada yang kuubah.` : "Tidak ada stok yang kuubah.";
  const outcome = result ? `Stok ${result.updated.length} barang sudah diperbarui dari ${result.file_name}: ${listUpdated(result.updated)}.` : nothing;
  const blocked = file.blocked.map(({ name, reserved, new_stock: stock }) => `${name} tidak kuubah: ${reserved} sudah dipesan pelanggan, sedangkan menurut berkasmu tinggal ${stock}.`);
  return { text: [outcome, ...blocked, ...file.skipped_rows].join(" ") };
}

function listUpdated(updated: StockResult["updated"]): string {
  const named = updated.slice(0, MENTIONED).map(({ name, before, after }) => `${name} dari ${before} menjadi ${after}`);
  const others = updated.length - named.length;
  return new Intl.ListFormat("id-ID").format(others > 0 ? [...named, `${others} barang lain`] : named);
}
