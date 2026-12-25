import { z } from "zod";
import { adjustStock as saveStock } from "../../domain/catalog/stock.ts";
import { compareStock, describeSkipped, describeTrades, type SkippedRow, type StockChange } from "../../domain/catalog/stock-sheet.ts";
import { BusinessError } from "../../domain/errors.ts";
import { findStockFile, type StockFile } from "../../domain/files/stock-file.ts";
import { formatWib } from "../../lib/time.ts";
import { stockRule } from "../policy/rules.ts";
import { reason, stockFileName } from "./inputs.ts";
import { defineTool } from "./tool.ts";

type Facts = { file: StockFile; changes: StockChange[]; left: StockChange[]; skipped: SkippedRow[] };
export type StockResult = {
  file_name: string;
  updated: { sku: string; name: string; before: number; after: number }[];
  skipped_rows: string[];
};

export const adjustStock = defineTool({
  name: "adjust_stock",
  label: "Perbarui stok",
  description:
    "Mengganti stok di katalog dengan isi berkas CSV yang diunggah pemilik. Angkanya diambil sistem dari berkasnya, jadi kamu tidak menuliskannya. " +
    "Panggil read_uploaded_file dulu, lalu isi file_name dari hasilnya, dan masukkan SKU di blocked ke skip_skus. " +
    "Semua perubahannya masuk ke satu Kartu Restu.",
  input: z.object({
    reason,
    file_name: stockFileName,
    skip_skus: z.array(z.string().min(1).max(40)).max(50).optional().describe("SKU yang tidak ikut diubah: semua yang ada di blocked, dan yang dikecualikan pemilik."),
  }),
  risk: "sensitive_data",
  scopes: ["mission"],
  source: "basis data",
  async load(tx, { file_name: name, skip_skus: skipSkus = [] }): Promise<Facts> {
    const file = await findStockFile(tx, name);
    const { changes, skipped } = await compareStock(tx, file);
    const isLeft = ({ sku }: StockChange) => skipSkus.includes(sku);
    const wanted = changes.filter((change) => !isLeft(change));
    if (wanted.length === 0) throw new BusinessError("NOTHING_TO_CHANGE", `Tidak ada stok yang perlu diubah menurut ${file.name}.`);
    return { file, changes: wanted, left: changes.filter(isLeft), skipped };
  },
  rule: ({ facts, ctx }) => stockRule(facts.changes, ctx.mandate),
  card: ({ facts: { file, changes, left, skipped } }) => ({
    title: `Perbarui stok ${changes.length} barang`,
    button: "Perbarui stok",
    risk: "sedang",
    undo: "Stok sebelumnya tetap tercatat di kartu ini, jadi bisa dikembalikan dengan berkas lain.",
    impact: changes.map(({ name, before, after }) => ({ label: name, before: `${before}`, after: `${after}` })),
    evidence: [
      `Angkanya dari ${file.name}, diunggah ${formatWib(file.createdAt)}`,
      ...describeTrades(changes),
      ...(left.length > 0 ? [`Tidak diubah: ${new Intl.ListFormat("id-ID").format(left.map(({ name }) => name))}.`] : []),
      ...describeSkipped(skipped),
    ],
    form: null,
  }),
  async run(tx, { facts: { file, changes, skipped }, ctx: { tenantId, runId, approvalId } }): Promise<StockResult> {
    await saveStock(tx, { tenantId, runId, approvalId, file }, changes);
    return { file_name: file.name, updated: changes.map(({ sku, name, before, after }) => ({ sku, name, before, after })), skipped_rows: describeSkipped(skipped) };
  },
  describe: ({ file_name: name }, output) => `Memperbarui stok ${output ? `${output.updated.length} barang ` : ""}dari ${name}`,
});
