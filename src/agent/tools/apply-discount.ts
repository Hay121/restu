import { z } from "zod";
import { BusinessError } from "../../domain/errors.ts";
import { discountProblem, findDiscountRulings, setDiscount, weighDiscount } from "../../domain/orders/discount.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { sumDiscounts } from "../../domain/store/usage.ts";
import { applyDiscount as priceWith, discountImpact, formatRupiah } from "../../lib/money.ts";
import { discountRule } from "../policy/rules.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

export const applyDiscount = defineTool({
  name: "apply_discount",
  label: "Beri diskon",
  description:
    "Memberi diskon persen atas harga barang pada draf pesanan, menggantikan diskon sebelumnya. Pakai hanya bila pelanggan memintanya, " +
    "sesudah drafnya disimpan dan sebelum ditagih. Isi percent persis seperti yang diminta, juga bila di atas batas otomatis: " +
    "sistem yang meminta restu pemilik, dan pemilik bisa mengubah angkanya. Jangan menurunkannya sendiri supaya tidak perlu restu. " +
    "Tagihan dan pesannya dibuat di giliran berikutnya, sesudah kamu membaca total yang baru.",
  input: z.object({ reason, order_code: orderCode, percent: z.number().int().min(1).max(100) }),
  risk: "write_internal",
  scopes: ["customer"],
  source: "basis data",
  async load(tx, { order_code: code, percent }, ctx) {
    const { approvalId } = ctx;
    const order = await findOrder(tx, code, reachOf(ctx));
    if (!approvalId && order.status === "draft" && order.discountPct === percent) {
      throw new BusinessError("ALREADY_APPLIED", `Diskon ${percent}% sudah berlaku di ${code}, jadi tidak ada yang perlu diubah. Totalnya ${formatRupiah(order.totalIdr)}.`);
    }
    // Keputusan lama mengikat agen, bukan pemiliknya: lewat kartu yang baru ia boleh berubah pikiran.
    const rulings = approvalId ? { approvedPct: null, refusedPct: null } : await findDiscountRulings(tx, order);
    return { order, rulings, ...(await weighDiscount(tx, order)) };
  },
  rule: ({ input: { percent }, facts: { order, rulings }, ctx }) =>
    discountRule({ percent, ...rulings, problem: discountProblem(order) }, ctx.mandate),
  usage: async (tx, { input: { percent }, facts: { order }, ctx }) => ({
    fuse: "discount_total_per_day_idr",
    total: (await sumDiscounts(tx, ctx.now, order.id)) + priceWith({ ...order, discountPct: percent }).discountIdr,
  }),
  card({ input: { percent }, facts: { order, lines, costIdr, past }, ctx }) {
    const { subtotalIdr, shippingCostIdr, discountPct: currentPct } = order;
    const goods = { currentPct, subtotalIdr, shippingCostIdr, costIdr };
    return {
      title: `Beri diskon ${percent}% untuk pesanan ${order.code}`,
      button: "Setujui diskon",
      risk: "sedang",
      undo: "Bisa dibatalkan sebelum dibayar.",
      impact: discountImpact(goods, percent),
      evidence: [
        past.times > 0 ? `Pernah diberi diskon ${past.times} kali, paling tinggi ${past.highestPct}%` : "Belum pernah diberi diskon",
        `Sisa stok sesudah pesanan ini: ${lines.map(({ left, name }) => `${left} ${name}`).join(", ")}`,
      ],
      form: {
        field: "percent",
        value: percent,
        autoMax: ctx.mandate.discount.auto_max_pct,
        max: ctx.mandate.discount.hard_max_pct,
        items: lines.map(({ qty, name, totalIdr }) => ({ qty, name, totalIdr })),
        ...goods,
      },
    };
  },
  async run(tx, { input: { percent }, facts: { order }, ctx: { tenantId, approvalId, now } }) {
    const saved = await setDiscount(tx, { tenantId, orderId: order.id, percent, approvalId, now });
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
