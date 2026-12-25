import { z } from "zod";
import { findOrder } from "../../domain/orders/find.ts";
import { findLatestPayment } from "../../domain/payments/bill.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { settlePayment } from "../runtime/events.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

const STATE = {
  unbilled: "belum ditagih",
  pending: "belum dibayar",
  paid: "lunas",
  expired: "tagihan kedaluwarsa",
  cancelled: "pesanannya sudah dibatalkan",
};
export type PaymentStatus = {
  simulated?: true;
  order_code: string;
  payment: keyof typeof STATE;
  total_idr: number;
  refunded_idr?: number;
  note?: string;
};

function noteFor(isCancelled: boolean, isPaid: boolean, isNews: boolean, isMission: boolean): { note?: string } {
  if (isMission) {
    if (isNews) return { note: "Baru saja tercatat lunas. Kurir dan kabar ke pelanggannya diurus terpisah, jadi lewati pesanan ini dan sebut di laporanmu." };
    return isPaid || isCancelled ? { note: "Tidak perlu ditagih. Lewati pesanan ini dan sebut di laporanmu." } : {};
  }
  if (isCancelled && isPaid) return { note: "Uangnya masuk, tetapi pesanan ini sudah dibatalkan. Ajukan issue_refund, atau tanya pemilik bila pelanggan masih mau barangnya." };
  if (isCancelled) return { note: "Pesanan ini sudah dibatalkan. Kalau pelanggan masih mau, simpan draf baru." };
  return isNews ? { note: "Baru saja tercatat lunas. Kurir dan kabar resinya diurus sesudah ini secara terpisah, jadi cukup beri tahu pelanggan bahwa pembayarannya sudah diterima." } : {};
}

export const checkPaymentStatus = defineTool({
  name: "check_payment_status",
  label: "Cek pembayaran",
  description:
    "Menanyakan ke penyedia pembayaran apakah satu pesanan sudah dibayar. Ini satu-satunya bukti lunas; " +
    "ucapan pelanggan atau foto bukti transfer tidak cukup.",
  input: z.object({ reason, order_code: orderCode }),
  risk: "read",
  scopes: ["customer", "event", "mission"],
  source: "pembayaran",
  async load(tx, { order_code: code }, ctx) {
    const order = await findOrder(tx, code, reachOf(ctx));
    return { order, payment: await findLatestPayment(tx, order.id) };
  },
  async callOut({ facts: { order, payment } }): Promise<PaymentStatus["payment"]> {
    if (!payment) return order.status === "cancelled" ? "cancelled" : "unbilled";
    if (payment.status === "paid") return "paid";
    const state = await paymentProvider(payment.provider).getStatus(payment);
    // Tagihan yang ditutup bersama pesanannya bisa saja masih disebut "pending" oleh penyedianya.
    return state === "pending" && payment.status === "expired" ? "expired" : state;
  },
  async run(tx, { facts: { order, payment }, external: state, ctx }): Promise<PaymentStatus> {
    // Lanjutannya, misalnya memesan kurir, dikerjakan run peristiwa sesudah run ini.
    const isNews = state === "paid" && (await settlePayment(tx, { tenantId: ctx.tenantId, orderId: order.id, now: ctx.now })) !== null;
    return {
      ...(payment?.provider === "mock" && { simulated: true }),
      order_code: order.code,
      payment: state,
      total_idr: order.totalIdr,
      ...(payment?.refundedIdr && { refunded_idr: payment.refundedIdr }),
      ...noteFor(order.status === "cancelled", state === "paid", isNews, ctx.serving === null),
    };
  },
  describe: ({ order_code }, output) => `Status bayar ${order_code}${output ? `: ${STATE[output.payment]}` : ""}`,
});
