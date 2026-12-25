import { z } from "zod";
import { withTenant } from "../../db/tenant.ts";
import { BusinessError } from "../../domain/errors.ts";
import { planRefund, recordRefund, type RefundPlan } from "../../domain/payments/refund.ts";
import { dropShipment, moveShipment } from "../../domain/shipping/shipment.ts";
import { countRefunds } from "../../domain/store/usage.ts";
import { ProviderError } from "../../integrations/errors.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { shippingProvider } from "../../integrations/shipping/index.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatAge } from "../../lib/time.ts";
import { refundRule } from "../policy/rules.ts";
import { once, refundKey } from "../runtime/once.ts";
import { goodsLine } from "./card-lines.ts";
import { item, orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

// Model tidak punya kolom nominal, jadi jumlahnya selalu dihitung server (INV-01). Hanya pemilik yang bisa mengubahnya.
const asked = z.object({
  reason,
  order_code: orderCode.optional(),
  items: z.array(item.extend({ sku: item.shape.sku.describe("SKU barang di pesanan itu.") })).min(1).max(20).optional().describe("Hanya bila sebagian barangnya. Kosongkan untuk seluruh pesanan."),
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
    const { payment, history, isManual } = facts;
    const amountIdr = input.amount_idr ?? facts.amountIdr;
    return refundRule({ amountIdr, paidIdr: payment.amountIdr, refusals: history.refusals, isMission: ctx.serving === null, isManual }, ctx.mandate);
  },
  usage: async (tx, { ctx }) => ({ fuse: "refunds_per_day", total: (await countRefunds(tx, ctx.now)) + 1 }),
  card({ facts, ctx }) {
    const plan = allowed(facts);
    const { order, payment, goods, amountIdr, isWhole, isManual, history, customerName } = plan;
    return {
      title: `Kembalikan ${formatRupiah(amountIdr)} untuk pesanan ${order.code}`,
      button: isManual ? "Catat refund" : "Kembalikan",
      risk: "tinggi",
      undo: "Tidak bisa dibatalkan.",
      impact: [
        ...(ctx.serving ? [] : [{ label: "Pelanggan", after: customerName }]), // Selain di misi, kartunya sudah menyebutnya.
        goodsLine(goods.map(({ qty, name }) => ({ qty, name, note: null }))),
        { label: "Dibayar pelanggan", after: formatRupiah(payment.amountIdr) },
        ...(isManual ? [{ label: "Cara mengirimnya", after: "Kamu transfer sendiri dari rekeningmu. Restu hanya mencatatnya" }] : []),
        { label: "Stok", after: describeStock(plan) },
        ...courierLines(plan),
        ...(isWhole && order.status !== "cancelled" ? [{ label: "Pesanan", after: "Ditutup" }] : []),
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
    const plan = allowed(facts);
    const { payment } = plan;
    const provider = paymentProvider(payment.provider);
    // Satu refund untuk satu pembayaran, jadi percobaan ulang tidak pernah mengirim uang dua kali.
    const request = { providerRef: payment.providerRef, amountIdr: input.amount_idr ?? plan.amountIdr, idemKey: refundKey(payment.id) };
    const send = async () => {
      const sent = await provider.refund(request);
      if (sent.status === "failed") throw new ProviderError(provider.name, "rejected", "REFUND_FAILED");
      return { ...sent, amountIdr: request.amountIdr };
    };
    if (plan.isWhole) await stopCourier(plan, ctx);
    if (plan.isManual) return { refundRef: `manual:${payment.id}`, status: "succeeded" as const, amountIdr: request.amountIdr };
    try {
      return await (provider.recognizesRepeatedRefund ? send() : once(ctx.tenantId, request.idemKey, send));
    } catch (error) {
      throw withStoppedCourier(plan, error);
    }
  },
  async run(tx, { input, facts, external: { refundRef, status, amountIdr }, ctx: { approvalId } }) {
    const { order, payment, goods, isWhole, isManual, courier, ...plan } = allowed(facts);
    const askedIdr = input.amount_idr ?? plan.amountIdr;
    const record = { paymentId: payment.id, amountIdr, goods, isWhole, reason: input.reason, providerRef: refundRef, status, approvalId };
    const { isCourierUnplanned } = await recordRefund(tx, { ...record, plannedCourierId: courier?.id });
    const notes = [
      // Terkirim oleh percobaan sebelumnya yang terputus, dengan nominal dari kartu yang lama.
      ...(amountIdr === askedIdr
        ? []
        : [`Dana ${formatRupiah(amountIdr)} ternyata sudah terkirim dari percobaan sebelumnya, bukan ${formatRupiah(askedIdr)}. Beri tahu pemilik dengan ask_owner.`]),
      ...(isManual ? ["Dulu dibayar langsung ke rekening pemilik, jadi pemilik yang mengirimnya kembali lewat transfer. Katakan itu, bukan bahwa dananya sudah sampai."] : []),
      ...(status === "pending" ? ["Penyedianya masih memproses, jadi katakan dananya sedang dikembalikan, bukan sudah sampai."] : []),
      ...(isCourierUnplanned
        ? [`Selagi dananya dikirim, kurir untuk ${order.code} ternyata baru dipesan, jadi stoknya belum ditambah. Beri tahu pemilik dengan ask_owner supaya barangnya tidak ikut berangkat.`]
        : []),
    ];
    return {
      ...(payment.provider === "mock" && !isManual && { simulated: true }),
      order_code: order.code,
      refunded_idr: amountIdr,
      ...(notes.length > 0 && { note: notes.join(" ") }),
    };
  },
  describe({ order_code: code }, output) {
    if (output) return `Refund ${formatRupiah(output.refunded_idr)} untuk ${output.order_code}`;
    return code ? `Refund untuk ${code}` : "Refund tanpa menyebut pesanannya";
  },
});

function describeStock({ order, isInStore }: RefundPlan): string {
  if (isInStore) return "Barangnya kembali ke stok, karena belum dikirim";
  return order.status === "cancelled" ? "Tidak berubah, karena pesanannya sudah dibatalkan dan tidak pernah dikirim" : "Tidak berubah, karena barangnya sudah keluar dari toko";
}

// Kalimatnya tetap sama sesudah kurirnya benar-benar dibatalkan. Kalau berubah, refund yang prosesnya mati di antara
// pembatalan dan pencatatannya dianggap basi, padahal uangnya bisa saja sudah keluar.
function courierLines({ courier, isCourierStopped, isWhole }: RefundPlan) {
  if (isWhole) return courier || isCourierStopped ? [{ label: "Kurir", after: "Pemesanannya dibatalkan" }] : [];
  return courier ? [{ label: "Kurir", after: "Tetap menjemput. Keluarkan barang ini dari paketnya" }] : [];
}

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

// Refund-nya gagal, tetapi kurirnya sudah telanjur batal. Tanpa keterangan ini agen mengira tidak ada yang berubah.
function withStoppedCourier({ order, isWhole, courier, isCourierStopped }: RefundPlan, error: unknown): unknown {
  if (!(error instanceof ProviderError) || !isWhole || !(courier || isCourierStopped)) return error;
  const aftermath = `Tetapi kurir untuk ${order.code} sudah telanjur dibatalkan, jadi pesanannya sekarang tanpa kurir. Sebutkan itu ke pemilik.`;
  return new ProviderError(error.provider, error.kind, error.code, aftermath);
}

// rule sudah melarang yang tidak punya pembayaran, jadi langkah sesudahnya selalu mendapat rencana.
function allowed(facts: RefundPlan | { problem: string }): RefundPlan {
  if ("problem" in facts) throw new Error(facts.problem);
  return facts;
}
