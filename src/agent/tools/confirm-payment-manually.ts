import { z } from "zod";
import type { TransferProof } from "../../db/schema.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { BusinessError } from "../../domain/errors.ts";
import { findLatestProof, pictureUrl } from "../../domain/files/files.ts";
import { countRefusals, findOrder, listOrderItems } from "../../domain/orders/find.ts";
import { requireOpenBill } from "../../domain/payments/bill.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatAge, formatWib } from "../../lib/time.ts";
import { manualPaymentRule } from "../policy/rules.ts";
import { settlePayment } from "../runtime/events.ts";
import { goodsLine } from "./card-lines.ts";
import { paidNote, type PaymentStatus } from "./check-payment-status.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

export const confirmPaymentManually = defineTool({
  name: "confirm_payment_manually",
  label: "Konfirmasi bayar manual",
  description:
    "Meminta pemilik mencocokkan rekeningnya, lalu menandai pesanannya lunas. Pakai hanya bila check_payment_status menjawab belum dibayar " +
    "padahal pelanggan tetap yakin sudah mentransfer, atau bila pemilik sendiri yang memerintahkannya.",
  input: z.object({ reason, order_code: orderCode }),
  risk: "money_in",
  scopes: ["customer", "mission"],
  source: "basis data",
  async load(tx, { order_code: code }, ctx) {
    const order = await findOrder(tx, code, reachOf(ctx));
    return {
      order,
      bill: await requireOpenBill(tx, order),
      items: await listOrderItems(tx, order.id),
      customerName: (await findCustomer(tx, order.customerId)).displayName,
      proof: ctx.serving && (await findLatestProof(tx, ctx.serving.conversationId)),
      refusals: await countRefusals(tx, "confirm_payment_manually", code),
      isPaidAtProvider: false,
    };
  },
  // Uangnya bisa sudah masuk ke penyedianya tanpa sempat dikabarkan ke toko.
  lookUp: async ({ facts }) => ({ ...facts, isPaidAtProvider: (await paymentProvider(facts.bill.provider).getStatus(facts.bill)) === "paid" }),
  rule: ({ facts: { order, isPaidAtProvider } }) => manualPaymentRule({ code: order.code, isPaidAtProvider }),
  card: ({ facts: { order, bill, items, customerName, proof, refusals }, ctx }) => ({
    title: `Tandai ${order.code} lunas`,
    button: "Tandai lunas",
    risk: "tinggi",
    undo: "Tidak bisa dibatalkan lewat Restu. Sesudah ini pesanannya langsung disiapkan untuk dikirim.",
    impact: [
      ...(ctx.serving ? [] : [{ label: "Pelanggan", after: customerName }]), // Selain di misi, kartunya sudah menyebutnya.
      goodsLine(items),
      { label: "Total", after: formatRupiah(order.totalIdr) },
      { label: "Status bayar", before: "Belum dibayar menurut penyedianya", after: "Lunas menurutmu" },
      { label: "Tautan bayar", after: "Ditutup, supaya tidak dibayar dua kali" },
    ],
    evidence: [
      `Ditagih ${formatAge(bill.createdAt, ctx.now)}`,
      ...(refusals > 0 ? [`Permintaan yang sama sudah pernah kamu tolak ${refusals} kali`] : []),
    ],
    form: null,
    ...(proof && { picture: { url: pictureUrl(proof), caption: `${proof.createdAt < bill.createdAt ? "Dikirim sebelum pesanan ini ditagih, jadi bisa untuk pesanan lain. " : ""}${describeProof(proof.meta.reading, order.totalIdr)}` } }),
  }),
  // Tautannya ditutup lebih dulu. Kalau tidak, pelanggannya bisa membayar pesanan yang sama untuk kedua kalinya.
  callOut: ({ facts: { bill } }) => paymentProvider(bill.provider).close(bill),
  async run(tx, { facts: { order, bill }, external: outcome, ctx }): Promise<PaymentStatus> {
    const { tenantId, now, serving, approvalId } = ctx;
    if (outcome === "closed" && !approvalId) throw new Error("Pesanan hanya boleh ditandai lunas sesudah direstui.");
    // "paid": pelanggannya membayar lewat tautan itu tepat sebelum ditutup, jadi yang memastikan tetap penyedianya.
    const proof = outcome === "paid" || !approvalId ? {} : { approvalId };
    if (!(await settlePayment(tx, { tenantId, orderId: order.id, now, ...proof }))) {
      throw new BusinessError("ORDER_CHANGED", `Keadaan ${order.code} baru saja berubah. Periksa dengan check_payment_status sebelum mencoba lagi.`);
    }
    return {
      ...(bill.provider === "mock" && { simulated: true }),
      order_code: order.code,
      payment: "paid",
      total_idr: order.totalIdr,
      note: paidNote(serving === null),
    };
  },
  describe: ({ order_code: code }, output) => (output ? `${code} ditandai lunas atas konfirmasi pemilik` : `Menandai ${code} lunas`),
});

// Yang terbaca AI di gambarnya, supaya pemilik tahu apa yang harus dicari di mutasinya.
function describeProof(reading: TransferProof | undefined, totalIdr: number): string {
  if (!reading) return "Isinya belum dibaca AI";
  if (!reading.isProof) return "Menurut AI, ini bukan bukti transfer";
  const { amountIdr, sentAt, reference } = reading;
  const amount =
    amountIdr === null ? "Nominalnya tidak terbaca" : `Tertulis ${formatRupiah(amountIdr)}, ${amountIdr === totalIdr ? "sama dengan" : "berbeda dari"} totalnya`;
  return [amount, sentAt && formatWib(new Date(sentAt)), reference && `nomor ${reference}`].filter(Boolean).join(", ");
}
