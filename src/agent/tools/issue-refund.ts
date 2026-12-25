import { z } from "zod";
import { withTenant } from "../../db/tenant.ts";
import { BusinessError } from "../../domain/errors.ts";
import { planRefund, recordRefund, type RefundPlan } from "../../domain/payments/refund.ts";
import { dropShipment, moveShipment } from "../../domain/shipping/shipment.ts";
import { countRefunds } from "../../domain/store/usage.ts";
import { paymentProvider, refundPayment } from "../../integrations/payments/index.ts";
import { shippingProvider } from "../../integrations/shipping/index.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatAge } from "../../lib/time.ts";
import { refundRule } from "../policy/rules.ts";
import { once } from "../runtime/once.ts";
import { goodsLine } from "./card-lines.ts";
import { item, orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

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
    "Pakai bila pelanggan meminta uangnya kembali dan masalahnya sudah jelas, atau bila pemilik memerintahkannya. Satu pembayaran hanya bisa dikembalikan satu kali.",
  input: asked as z.ZodType<Input>,
  ownerInput: asked.extend({ amount_idr: z.number().int().min(1) }),
  risk: "money_out",
  scopes: ["customer", "event", "mission"],
  source: "pembayaran",
  load: (tx, { order_code: code, items }, ctx) => planRefund(tx, { reach: reachOf(ctx), code, items }),
  rule({ input, facts, ctx }) {
    if ("problem" in facts) return { kind: "DENY", ruleId: "INV-03", reason: facts.problem };
    const { payment, history } = facts;
    const amountIdr = input.amount_idr ?? facts.amountIdr;
    return refundRule({ amountIdr, paidIdr: payment.amountIdr, refusals: history.refusals, isMission: ctx.serving === null }, ctx.mandate);
  },
  usage: async (tx, { ctx }) => ({ fuse: "refunds_per_day", total: (await countRefunds(tx, ctx.now)) + 1 }),
  card({ facts, ctx }) {
    const { order, payment, goods, amountIdr, isWhole, courier, isInStore, history, customerName } = allowed(facts);
    return {
      title: `Kembalikan ${formatRupiah(amountIdr)} untuk pesanan ${order.code}`,
      button: "Kembalikan",
      risk: "tinggi",
      undo: "Tidak bisa dibatalkan.",
      impact: [
        ...(ctx.serving ? [] : [{ label: "Pelanggan", after: customerName }]), // Selain di misi, kartunya sudah menyebutnya.
        goodsLine(goods.map(({ qty, name }) => ({ qty, name, note: null }))),
        { label: "Dibayar pelanggan", after: formatRupiah(payment.amountIdr) },
        { label: "Stok", after: isInStore ? "Barangnya kembali ke stok, karena belum dikirim" : "Tidak berubah, karena barangnya sudah keluar dari toko" },
        ...(courier ? [{ label: "Kurir", after: isWhole ? "Pemesanannya dibatalkan" : "Tetap menjemput. Keluarkan barang ini dari paketnya" }] : []),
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
  async callOut({ input, facts, ctx }) {
    const { payment, amountIdr, isWhole } = allowed(facts);
    if (isWhole) await stopCourier(allowed(facts), ctx);
    // Satu refund untuk satu pembayaran, jadi percobaan ulang tidak pernah mengirim uang dua kali.
    const request = { providerRef: payment.providerRef, amountIdr: input.amount_idr ?? amountIdr, idemKey: `refund:${payment.id}` };
    const send = () => refundPayment(payment.provider, request);
    return paymentProvider(payment.provider).recognizesRepeatedRefund ? send() : once(ctx.tenantId, request.idemKey, send);
  },
  async run(tx, { input, facts, external: { refundRef, status, provider }, ctx }) {
    const { order, payment, goods, isWhole, ...plan } = allowed(facts);
    const amountIdr = input.amount_idr ?? plan.amountIdr;
    const { approvalId } = ctx;
    await recordRefund(tx, { paymentId: payment.id, amountIdr, goods, isWhole, reason: input.reason, providerRef: refundRef, status, approvalId });
    return {
      ...(provider === "mock" && { simulated: true }),
      order_code: order.code,
      refunded_idr: amountIdr,
      ...(status === "pending" && { note: "Penyedianya masih memproses, jadi katakan dananya sedang dikembalikan, bukan sudah sampai." }),
    };
  },
  describe({ order_code: code }, output) {
    if (output) return `Refund ${formatRupiah(output.refunded_idr)} untuk ${output.order_code}`;
    return code ? `Refund untuk ${code}` : "Refund tanpa menyebut pesanannya";
  },
});

// Kurirnya dihentikan lebih dulu, supaya barangnya tidak tetap berangkat sesudah uangnya kembali. Pembatalannya disimpan saat
// itu juga, karena tetap terjadi walau refund-nya kemudian gagal.
async function stopCourier({ order, courier }: RefundPlan, { tenantId, now }: { tenantId: string; now: Date }) {
  if (!courier) return;
  const provider = shippingProvider(courier.provider);
  if ((await provider.cancel(courier)) === "cancelled") {
    await withTenant(tenantId, (tx) => dropShipment(tx, { tenantId, order, shipment: courier, now }));
    return;
  }
  const news = await provider.getStatus(courier);
  await withTenant(tenantId, (tx) => moveShipment(tx, { tenantId, shipment: courier, news, now }));
  throw new BusinessError("COURIER_LEFT", `Paket ${order.code} baru saja dibawa kurir, jadi kurirnya tidak bisa dibatalkan dan dananya belum dikembalikan. Panggil lagi bila pelanggan tetap ingin refund.`);
}

// rule sudah melarang yang tidak punya pembayaran, jadi langkah sesudahnya selalu mendapat rencana.
function allowed(facts: RefundPlan | { problem: string }): RefundPlan {
  if ("problem" in facts) throw new Error(facts.problem);
  return facts;
}
