import { z } from "zod";
import { dayRange, describeRange, readSales } from "../../domain/store/sales.ts";
import { formatRupiah } from "../../lib/money.ts";
import { days, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

export type SalesSummary = {
  from_date: string;
  to_date: string;
  paid_orders: number;
  income_idr: number;
  received_idr: number;
  refunded_idr: number;
  discount_idr: number;
  shipping_idr: number;
  best_sellers: { name: string; qty: number }[];
};

export const getSalesSummary = defineTool({
  name: "get_sales_summary",
  label: "Ringkasan penjualan",
  description:
    "Merangkum penjualan satu hari atau lebih menurut kapan pesanannya dibayar. income_idr adalah omzetnya: uang yang masuk termasuk ongkir, " +
    "sesudah dikurangi yang dikembalikan. Sebut angkanya persis seperti di sini.",
  input: z.object({ reason, ...days }),
  risk: "read",
  scopes: ["mission"],
  source: "basis data",
  async run(tx, { input: { from_date: from, to_date: to }, ctx: { now } }): Promise<SalesSummary> {
    const { range, rows, total, bestSellers } = await readSales(tx, dayRange(from, to, now));
    return {
      from_date: range.from,
      to_date: range.to,
      paid_orders: rows.length,
      income_idr: total.incomeIdr,
      received_idr: total.paidIdr,
      refunded_idr: total.refundedIdr,
      discount_idr: total.discountIdr,
      shipping_idr: total.shippingCostIdr,
      best_sellers: bestSellers,
    };
  },
  describe: (_input, output) =>
    output
      ? `Merangkum penjualan ${describeRange({ from: output.from_date, to: output.to_date })}: ${output.paid_orders} pesanan, omzet ${formatRupiah(output.income_idr)}`
      : "Merangkum penjualan",
});
