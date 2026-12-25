import { z } from "zod";
import { BusinessError } from "../../domain/errors.ts";
import { findReceipt, readReceipt, receiptName, saveReceipt, type Receipt } from "../../domain/files/receipt.ts";
import { drawReceipt } from "../../domain/files/receipt-pdf.ts";
import { salesReportName, saveSalesReport } from "../../domain/files/sales-report.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { dayRange, describeRange, readSales, type Sales } from "../../domain/store/sales.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatWib } from "../../lib/time.ts";
import { days, orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf, type ToolCard } from "./tool.ts";

type Facts =
  | { kind: "receipt"; order: Awaited<ReturnType<typeof findOrder>>; receipt: Receipt; isIssued: boolean }
  | { kind: "sales_report"; sales: Sales };
export type ReceiptResult = { file_name: string; order_code: string; paid_idr: number; note?: string };
export type SalesReportResult = { file_name: string; from_date: string; to_date: string; paid_orders: number; income_idr: number };

export const createDocument = defineTool({
  name: "create_document",
  label: "Buat dokumen",
  description:
    "Membuat berkas yang isinya disusun sistem dari catatan toko. receipt: kuitansi PDF untuk satu pesanan yang sudah lunas, dengan mengisi order_code. " +
    "Kalau kamu punya send_customer_message, kirimkan ke pelanggan dengan mengisi receipt_for. Kalau tidak, kuitansinya tampil di laporan misinya, dan pelanggannya belum menerimanya. " +
    "sales_report: rekap penjualan CSV untuk pemilik, hanya dalam misi. Berkasnya tampil sendiri di laporan misinya, jadi jangan menulis tautannya.",
  input: z.object({ reason, kind: z.enum(["receipt", "sales_report"]), order_code: orderCode.optional(), ...days }),
  risk: "write_internal",
  scopes: ["event", "mission"],
  source: "berkas",
  async load(tx, { kind, order_code: code, from_date: from, to_date: to }, ctx): Promise<Facts> {
    if (kind === "sales_report") {
      // Run peristiwa juga punya tool ini, padahal hanya boleh menyentuh satu pesanan (INV-06).
      if (ctx.serving) throw new BusinessError("OWNER_ONLY", "Rekap penjualan hanya dibuat atas perintah pemilik.");
      return { kind, sales: await readSales(tx, dayRange(from, to, ctx.now)) };
    }
    if (!code) throw new BusinessError("NO_ORDER_CODE", "Isi order_code dengan kode pesanan yang mau dibuatkan kuitansi.");
    const order = await findOrder(tx, code, reachOf(ctx));
    return { kind, order, receipt: await readReceipt(tx, order, ctx.now), isIssued: (await findReceipt(tx, order.id)) !== null };
  },
  card: ({ facts }) => (facts.kind === "receipt" ? receiptCard(facts.receipt) : salesReportCard(facts.sales)),
  // Digambar di luar transaksi, karena lamanya mengikuti panjang isinya.
  callOut: async ({ facts }) => (facts.kind === "receipt" && !facts.isIssued ? drawReceipt(facts.receipt) : null),
  async run(tx, { facts, external: content, ctx: { tenantId, runId, approvalId } }): Promise<ReceiptResult | SalesReportResult> {
    if (facts.kind === "sales_report") {
      const { range, rows, total } = facts.sales;
      const name = await saveSalesReport(tx, { tenantId, runId, approvalId }, facts.sales);
      return { file_name: name, from_date: range.from, to_date: range.to, paid_orders: rows.length, income_idr: total.incomeIdr };
    }
    const { order, receipt, isIssued } = facts;
    if (content) await saveReceipt(tx, { tenantId, runId, approvalId, order, content });
    return {
      file_name: receiptName(order.code),
      order_code: order.code,
      paid_idr: receipt.paidIdr,
      ...(isIssued && { note: "Kuitansinya sudah pernah dibuat, jadi berkas yang sama dipakai lagi." }),
    };
  },
  describe({ kind, order_code: code }, output) {
    if (kind === "receipt") return output && "note" in output ? `Kuitansi ${code} sudah pernah dibuat` : `Membuat kuitansi ${code ?? ""}`.trim();
    return output && "from_date" in output ? `Membuat rekap penjualan ${describeRange({ from: output.from_date, to: output.to_date })}` : "Membuat rekap penjualan";
  },
});

const receiptCard = ({ orderCode: code, customerName, paidIdr, paidAt }: Receipt): ToolCard => ({
  title: `Buat kuitansi untuk ${code}`,
  button: "Buat kuitansi",
  risk: "sedang",
  undo: "Kuitansi yang sudah dibuat tidak bisa diubah.",
  impact: [
    { label: "Pelanggan", after: customerName },
    { label: "Total dibayar", after: formatRupiah(paidIdr) },
  ],
  evidence: [`Lunas ${formatWib(paidAt)}`],
  form: null,
});

// Angkanya tidak masuk dampak, supaya pembayaran yang masuk sesudah kartunya tampil tidak menggugurkan persetujuannya.
const salesReportCard = ({ range, rows, total }: Sales): ToolCard => ({
  title: `Buat rekap penjualan ${describeRange(range)}`,
  button: "Buat rekap",
  risk: "sedang",
  undo: "Isi tokomu tidak berubah. Berkasnya hanya bisa dibuka dari tokomu.",
  impact: [{ label: "Berkas baru", after: salesReportName(range) }],
  evidence: [`Saat ini ${rows.length} pesanan, omzet ${formatRupiah(total.incomeIdr)}`],
  form: null,
});
