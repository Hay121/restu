import { z } from "zod";
import { findReceipt, readReceipt, receiptName, saveReceipt } from "../../domain/files/receipt.ts";
import { drawReceipt } from "../../domain/files/receipt-pdf.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatWib } from "../../lib/time.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

export type DocumentResult = { file_name: string; order_code: string; paid_idr: number; note?: string };

export const createDocument = defineTool({
  name: "create_document",
  label: "Buat dokumen",
  description:
    "Membuat berkas yang isinya disusun sistem dari catatan toko. receipt: kuitansi PDF untuk satu pesanan yang sudah lunas; " +
    "sesudah itu kirimkan ke pelanggan dengan send_customer_message dan isi receipt_for.",
  input: z.object({ reason, kind: z.enum(["receipt"]), order_code: orderCode }),
  risk: "write_internal",
  scopes: ["event", "mission"],
  source: "berkas",
  async load(tx, { order_code: code }, ctx) {
    const order = await findOrder(tx, code, reachOf(ctx));
    return { order, receipt: await readReceipt(tx, order, ctx.now), isIssued: (await findReceipt(tx, order.id)) !== null };
  },
  card: ({ facts: { receipt } }) => ({
    title: `Buat kuitansi untuk ${receipt.orderCode}`,
    button: "Buat kuitansi",
    risk: "sedang",
    undo: "Kuitansi yang sudah dibuat tidak bisa diubah.",
    impact: [
      { label: "Pelanggan", after: receipt.customerName },
      { label: "Total dibayar", after: formatRupiah(receipt.paidIdr) },
    ],
    evidence: [`Lunas ${formatWib(receipt.paidAt)}`],
    form: null,
  }),
  // Digambar di luar transaksi, karena lamanya mengikuti panjang isinya.
  callOut: async ({ facts: { receipt, isIssued } }) => (isIssued ? null : drawReceipt(receipt)),
  async run(tx, { facts: { order, receipt, isIssued }, external: content, ctx: { tenantId, runId, approvalId } }): Promise<DocumentResult> {
    if (content) await saveReceipt(tx, { tenantId, runId, approvalId, order, content });
    return {
      file_name: receiptName(order.code),
      order_code: order.code,
      paid_idr: receipt.paidIdr,
      ...(isIssued && { note: "Kuitansinya sudah pernah dibuat, jadi berkas yang sama dipakai lagi." }),
    };
  },
  describe: ({ order_code: code }, output) => (output?.note ? `Kuitansi ${code} sudah pernah dibuat` : `Membuat kuitansi ${code}`),
});
