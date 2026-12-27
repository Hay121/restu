import { and, asc, eq, gt, inArray, sum } from "drizzle-orm";
import { products, stockMovements } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { toCsv } from "../../lib/csv.ts";
import { readCsv } from "../../lib/read-csv.ts";
import { BusinessError } from "../errors.ts";

export type SkippedRow = { line: number; problem: string };
type StockRow = { line: number; sku: string; stock: number };
// before dan after: stok di katalog. Yang dipesan tetapi belum dibayar masih dihitung di dalamnya (reserved). Yang sudah
// dibayar tidak, walau barangnya masih menunggu kurir. written: angka di berkasnya.
export type StockChange = { productId: string; sku: string; name: string; before: number; after: number; reserved: number; written: number };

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
    throw new BusinessError("BAD_CSV", "Baris pertamanya harus memuat nama kolom, paling sedikit sku dan stok. Unduh contohnya untuk melihat susunannya.");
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

const MAX_CHANGES = 50; // Supaya semuanya masih terbaca di satu Kartu Restu.

// Angka di berkasnya dianggap benar saat diunggah (createdAt; kosong berarti baru saja). Yang terjual sesudah itu dikurangkan
// dan yang kembali ditambahkan. Kalau tidak, barang yang sudah laku kembali ke stok dan bisa terjual dua kali.
export async function compareStock(tx: Tx, { content, createdAt }: { content: Buffer; createdAt?: Date }) {
  const { rows, skipped } = readStockSheet(content);
  const goods = new Map((await tx.select().from(products).where(eq(products.isActive, true))).map((product) => [product.sku, product]));
  const trades = createdAt ? await countTradesSince(tx, createdAt) : new Map<string, number>();
  const unknown = rows.filter(({ sku }) => !goods.has(sku)).map(({ line }) => ({ line, problem: "SKU-nya tidak ada di katalog" }));
  const known = rows.flatMap(({ sku, stock }): StockChange[] => {
    const product = goods.get(sku);
    if (!product) return [];
    const after = Math.max(0, stock + (trades.get(product.id) ?? 0));
    return [{ productId: product.id, sku, name: product.name, before: product.stock, after, reserved: product.reserved, written: stock }];
  });
  const changes = known.filter(({ before, after }) => before !== after);
  if (changes.length > MAX_CHANGES) {
    throw new BusinessError("TOO_MANY_CHANGES", `Berkas ini mengubah ${changes.length} barang, sedangkan yang muat di satu kartu paling banyak ${MAX_CHANGES}. Bagi berkasnya, lalu unggah satu per satu.`);
  }
  return { changes, unchanged: known.length - changes.length, skipped: inOrder([...skipped, ...unknown]) };
}

// Selisih stok tiap barang sejak saat itu: terjual berarti negatif, dananya kembali sebelum dikirim berarti positif.
async function countTradesSince(tx: Tx, since: Date): Promise<Map<string, number>> {
  const rows = await tx
    .select({ productId: stockMovements.productId, qty: sum(stockMovements.delta).mapWith(Number) })
    .from(stockMovements)
    .where(and(inArray(stockMovements.reason, ["sale", "refund"]), gt(stockMovements.createdAt, since)))
    .groupBy(stockMovements.productId);
  return new Map(rows.map(({ productId, qty }) => [productId, qty]));
}

// Yang di berkasnya kurang dari yang sudah dipesan pelanggan tidak bisa dipakai (INV-07).
export const isShort = ({ after, reserved }: StockChange) => after < reserved;

const EXAMPLES = { count: 3, added: 10 };

// Berkas contoh dari katalog toko ini, yang tinggal diganti angkanya. Tiga barang yang paling sedikit sudah ditambah,
// supaya contohnya langsung punya perubahan.
export async function writeStockExample(tx: Tx): Promise<string> {
  const goods = await tx.select().from(products).where(eq(products.isActive, true)).orderBy(asc(products.name));
  const low = goods.toSorted((a, b) => a.stock - a.reserved - (b.stock - b.reserved)).slice(0, EXAMPLES.count);
  return toCsv([["sku", "nama", "stok"], ...goods.map((product) => [product.sku, product.name, product.stock + (low.includes(product) ? EXAMPLES.added : 0)])]);
}

const inOrder = (skipped: SkippedRow[]) => skipped.toSorted((a, b) => a.line - b.line);

const SHOWN = 5;

// Untuk layar, kartu, dan model. Isi selnya tidak ikut ditulis, hanya nomor barisnya.
export function describeSkipped(skipped: SkippedRow[]): string[] {
  const lines = skipped.slice(0, SHOWN).map(({ line, problem }) => `Baris ${line}: ${problem}.`);
  return skipped.length > SHOWN ? [...lines, `${skipped.length - SHOWN} baris lain juga dilewati.`] : lines;
}

// Untuk kartu, supaya pemilik tahu kenapa angkanya tidak sama dengan yang ia tulis.
export function describeTrades(changes: StockChange[]): string[] {
  const adjusted = changes.filter(({ after, written }) => after !== written).map(({ name, after, written }) => `${name} dari ${written} menjadi ${after}`);
  const others = adjusted.length - SHOWN;
  const lines = others > 0 ? [...adjusted.slice(0, SHOWN), `${others} barang lain`] : adjusted;
  return lines.length > 0 ? [`Disesuaikan dengan penjualan sesudah berkasnya diunggah: ${new Intl.ListFormat("id-ID").format(lines)}.`] : [];
}

// SKU yang ditulis dua kali dengan angka sama dihitung sekali. Kalau angkanya berbeda, tidak ada yang dipakai.
function dropContradictions(rows: StockRow[], skipped: SkippedRow[]) {
  const first = new Map<string, StockRow>();
  const contradicted = new Set<string>();
  for (const row of rows) {
    const earlier = first.get(row.sku);
    if (!earlier) first.set(row.sku, row);
    else if (earlier.stock !== row.stock) contradicted.add(row.sku);
  }
  const unclear = rows.filter(({ sku }) => contradicted.has(sku)).map(({ line }) => ({ line, problem: "SKU-nya ditulis lebih dari sekali dengan angka berbeda" }));
  return { rows: [...first.values()].filter(({ sku }) => !contradicted.has(sku)), skipped: inOrder([...skipped, ...unclear]) };
}
