import { readCsv } from "../../lib/read-csv.ts";
import { BusinessError } from "../errors.ts";

export type SkippedRow = { line: number; problem: string };
type StockRow = { line: number; sku: string; stock: number };

// Yang lebih dulu ditulis menang, misalnya bila berkasnya memuat stok lama dan stok baru.
const SKU_COLUMNS = ["sku", "kode barang", "kode"];
const STOCK_COLUMNS = ["stok baru", "stok", "stock"];
const WHOLE_NUMBER = /^\d{1,6}$/;
const RESAVE = "Di Excel atau Google Sheets, simpan sebagai CSV, lalu unggah hasilnya.";

// Isi berkas stok dari pemilik. Yang diambil hanya SKU dan angkanya; baris yang meragukan dilewati dan disebut nomornya,
// supaya tidak ada angka yang ditebak.
export function readStockSheet(content: Buffer): { rows: StockRow[]; skipped: SkippedRow[] } {
  const text = content.toString("utf8");
  if (text.includes("\0")) throw new BusinessError("BAD_CSV", `Berkas ini bukan CSV. ${RESAVE}`); // Berkas Excel asli, misalnya.
  const sheet = readCsv(text);
  if (!sheet) throw new BusinessError("BAD_CSV", `Ada tanda petik yang tidak ditutup, jadi isinya tidak bisa dibaca. ${RESAVE}`);

  const [header, ...body] = sheet;
  const columnOf = (names: string[]) => names.map((name) => header?.cells.findIndex((cell) => cell.trim().toLowerCase() === name) ?? -1).find((index) => index >= 0);
  const skuColumn = columnOf(SKU_COLUMNS);
  const stockColumn = columnOf(STOCK_COLUMNS);
  if (skuColumn === undefined || stockColumn === undefined) {
    throw new BusinessError("BAD_CSV", "Baris pertamanya harus memuat nama kolom, paling sedikit sku dan stok. Lihat berkas contohnya.");
  }

  const rows: StockRow[] = [];
  const skipped: SkippedRow[] = [];
  for (const { line, cells } of body) {
    const sku = cells[skuColumn]?.trim() ?? "";
    const stock = cells[stockColumn]?.trim() ?? "";
    if (!sku) skipped.push({ line, problem: "SKU-nya kosong" });
    else if (!WHOLE_NUMBER.test(stock)) skipped.push({ line, problem: "angka stoknya tidak terbaca" });
    else rows.push({ line, sku, stock: Number(stock) });
  }
  const result = dropContradictions(rows, skipped);
  if (result.rows.length === 0) throw new BusinessError("BAD_CSV", ["Belum ada baris stok yang bisa dibaca.", ...describeSkipped(result.skipped)].join(" "));
  return result;
}

const SHOWN = 5;

// Untuk layar, kartu, dan model. Isi selnya tidak ikut ditulis, hanya nomor barisnya.
export function describeSkipped(skipped: SkippedRow[]): string[] {
  const lines = skipped.slice(0, SHOWN).map(({ line, problem }) => `Baris ${line}: ${problem}.`);
  return skipped.length > SHOWN ? [...lines, `${skipped.length - SHOWN} baris lain juga dilewati.`] : lines;
}

// SKU yang ditulis dua kali dengan angka sama dihitung sekali. Kalau angkanya berbeda, tidak ada yang dipakai.
function dropContradictions(rows: StockRow[], skipped: SkippedRow[]) {
  const written = Map.groupBy(rows, ({ sku }) => sku);
  const isContradicted = ({ sku }: StockRow) => new Set(written.get(sku)?.map(({ stock }) => stock)).size > 1;
  const contradicted = rows.filter(isContradicted).map(({ line }) => ({ line, problem: "SKU-nya ditulis lebih dari sekali dengan angka berbeda" }));
  return {
    rows: rows.filter((row) => !isContradicted(row) && written.get(row.sku)?.[0] === row),
    skipped: [...skipped, ...contradicted].sort((a, b) => a.line - b.line),
  };
}
