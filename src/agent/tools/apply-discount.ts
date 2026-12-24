import { z } from "zod";
import { discountProblem, findRefusedDiscount, setDiscount, weighDiscount } from "../../domain/orders/discount.ts";
import { findCustomerOrder } from "../../domain/orders/find.ts";
import { applyDiscount as priceAfter, formatMargin, formatRupiah } from "../../lib/money.ts";
import { discountRule } from "../policy/rules.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

export const applyDiscount = defineTool({
  name: "apply_discount",
  label: "Beri diskon",
  description:
    "Memberi diskon persen atas harga barang pada draf pesanan, menggantikan diskon sebelumnya. Pakai hanya bila pelanggan memintanya, " +
    "sesudah drafnya disimpan dan sebelum ditagih. Tagihan dan pesannya dibuat di giliran berikutnya, sesudah kamu membaca total yang baru.",
  input: z.object({ reason, order_code: orderCode, percent: z.number().int().min(1).max(100) }),
  risk: "write_internal",
  scopes: ["customer"],
  source: "basis data",
  async load(tx, { order_code: code }, { customerId, approvalId }) {
    const order = await findCustomerOrder(tx, { code, customerId });
    // Penolakan lama mengikat agen, bukan pemiliknya: lewat kartu yang baru ia boleh berubah pikiran.
    const refusedPct = approvalId ? null : await findRefusedDiscount(tx, order);
    return { order, refusedPct, ...(await weighDiscount(tx, order)) };
  },
  rule: ({ input: { percent }, facts: { order, refusedPct }, ctx }) =>
    discountRule({ percent, refusedPct, problem: discountProblem(order) }, ctx.mandate),
  card({ input: { percent }, facts: { order, lines, costIdr, past }, ctx }) {
    const { subtotalIdr, shippingCostIdr } = order;
    const after = priceAfter({ subtotalIdr, shippingCostIdr, discountPct: percent });
    return {
      title: `Beri diskon ${percent}% untuk pesanan ${order.code}`,
      button: "Setujui diskon",
      risk: "sedang",
      undo: "Bisa dibatalkan sebelum dibayar.",
      impact: [
        { label: "Total", before: formatRupiah(order.totalIdr), after: formatRupiah(after.totalIdr) },
        { label: "Margin perkiraan", before: formatMargin({ ...order, costIdr }), after: formatMargin({ subtotalIdr, costIdr, ...after }) },
      ],
      evidence: [
        past.times > 0 ? `Pernah diberi diskon ${past.times} kali, paling tinggi ${past.highestPct}%` : "Belum pernah diberi diskon",
        `Sisa stok sesudah pesanan ini: ${lines.map(({ left, name }) => `${left} ${name}`).join(", ")}`,
      ],
      form: { field: "percent", value: percent, max: ctx.mandate.discount.hard_max_pct, subtotalIdr, shippingCostIdr, costIdr },
    };
  },
  async run(tx, { input: { percent }, facts: { order }, ctx: { tenantId, approvalId } }) {
    const saved = await setDiscount(tx, { tenantId, orderId: order.id, percent, approvalId });
    return {
      order_code: saved.code,
      subtotal_idr: saved.subtotalIdr,
      discount_pct: saved.discountPct,
      discount_idr: saved.discountIdr,
      shipping_cost_idr: saved.shippingCostIdr,
      total_idr: saved.totalIdr,
    };
  },
  describe: ({ percent, order_code: code }, output) =>
    output ? `Diskon ${output.discount_pct}% untuk ${code}. Total jadi ${formatRupiah(output.total_idr)}` : `Diskon ${percent}% untuk ${code}`,
});
