import { z } from "zod";
import { isUnsent, planRefund, recordRefund, type RefundPlan } from "../../domain/payments/refund.ts";
import { countRefunds } from "../../domain/store/usage.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatAge } from "../../lib/time.ts";
import { refundRule } from "../policy/rules.ts";
import { goodsLine } from "./card-lines.ts";
import { item, orderCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

// Model tidak punya kolom nominal, jadi jumlahnya selalu dihitung server (INV-01). Hanya pemilik yang bisa mengubahnya.
const asked = z.object({
  reason,
  order_code: orderCode.optional(),
  items: z.array(item).min(1).max(20).optional().describe("Hanya bila sebagian barangnya. Kosongkan untuk seluruh pesanan."),
});
type Input = z.infer<typeof asked> & { amount_idr?: number };

export const issueRefund = defineTool({
  name: "issue_refund",
  label: "Refund",
  description:
    "Mengembalikan dana pesanan yang sudah dibayar, seluruhnya atau untuk sebagian barang. Jumlahnya dihitung sistem. " +
    "Pakai bila pelanggan meminta uangnya kembali dan masalahnya sudah jelas. Satu pembayaran hanya bisa dikembalikan satu kali.",
  input: asked as z.ZodType<Input>,
  ownerInput: asked.extend({ amount_idr: z.number().int().min(1) }),
  risk: "money_out",
  scopes: ["customer"],
  source: "pembayaran",
  load: (tx, { order_code: code, items }, { customerId }) => planRefund(tx, { customerId, code, items }),
  rule({ input, facts, ctx }) {
    if ("problem" in facts) return { kind: "DENY", ruleId: "INV-03", reason: facts.problem };
    const { payment, history } = facts;
    return refundRule({ amountIdr: input.amount_idr ?? facts.amountIdr, paidIdr: payment.amountIdr, refusals: history.refusals }, ctx.mandate);
  },
  usage: async (tx, { ctx }) => ({ fuse: "refunds_per_day", total: (await countRefunds(tx, ctx.now)) + 1 }),
  card({ facts, ctx }) {
    const { order, payment, goods, amountIdr, isWhole, history } = allowed(facts);
    return {
      title: `Kembalikan ${formatRupiah(amountIdr)} untuk pesanan ${order.code}`,
      button: "Kembalikan",
      risk: "tinggi",
      undo: "Tidak bisa dibatalkan.",
      impact: [
        goodsLine(goods.map(({ qty, name }) => ({ qty, name, note: null }))),
        { label: "Dibayar pelanggan", after: formatRupiah(payment.amountIdr) },
        { label: "Stok", after: isUnsent(order) ? "Barangnya kembali ke stok, karena belum dikirim" : "Tidak berubah, karena barangnya sudah dikirim" },
        ...(isWhole ? [{ label: "Pesanan", after: "Ditutup" }] : []),
      ],
      evidence: [
        ...(payment.paidAt ? [`Dibayar ${formatAge(payment.paidAt, ctx.now)}`] : []),
        history.times > 0 ? `Pernah menerima refund ${history.times} kali, total ${formatRupiah(history.totalIdr)}` : "Belum pernah menerima refund",
        ...(history.refusals > 0 ? [`Refund pesanan ini sudah pernah kamu tolak ${history.refusals} kali`] : []),
      ],
      form: { field: "amount_idr", value: amountIdr, max: payment.amountIdr },
    };
  },
  async callOut({ input, facts }) {
    const { payment, amountIdr } = allowed(facts);
    // Satu refund untuk satu pembayaran, jadi percobaan ulang tidak pernah mengirim uang dua kali.
    const request = { providerRef: payment.providerRef, amountIdr: input.amount_idr ?? amountIdr, idemKey: `refund:${payment.id}` };
    return paymentProvider(payment.provider).refund(request);
  },
  async run(tx, { input, facts, external: { refundRef }, ctx }) {
    const { order, payment, goods, isWhole, ...plan } = allowed(facts);
    const amountIdr = input.amount_idr ?? plan.amountIdr;
    const { approvalId } = ctx;
    await recordRefund(tx, { paymentId: payment.id, amountIdr, goods, isWhole, reason: input.reason, providerRef: refundRef, approvalId });
    return { ...(payment.provider === "mock" && { simulated: true }), order_code: order.code, refunded_idr: amountIdr };
  },
  describe({ order_code: code }, output) {
    if (output) return `Refund ${formatRupiah(output.refunded_idr)} untuk ${output.order_code}`;
    return code ? `Refund untuk ${code}` : "Refund tanpa menyebut pesanannya";
  },
});

// rule sudah melarang yang tidak punya pembayaran, jadi langkah sesudahnya selalu mendapat rencana.
function allowed(facts: RefundPlan | { problem: string }): RefundPlan {
  if ("problem" in facts) throw new Error(facts.problem);
  return facts;
}
