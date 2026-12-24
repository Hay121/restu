import { z } from "zod";
import { findCustomerOrder } from "../../domain/orders/find.ts";
import { findLatestPayment, markPaid } from "../../domain/payments/bill.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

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
  async load(tx, { order_code: code }, { customerId }) {
    const order = await findCustomerOrder(tx, { code, customerId });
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
    if (state === "paid") await markPaid(tx, { tenantId: ctx.tenantId, orderId: order.id, now: ctx.now });
    return {
      ...(payment?.provider === "mock" && { simulated: true }),
      order_code: order.code,
      payment: state,
      total_idr: order.totalIdr,
      ...(payment?.refundedIdr && { refunded_idr: payment.refundedIdr }),
      ...(order.status === "cancelled" && { note: "Pesanan ini sudah dibatalkan. Kalau pelanggan masih mau, simpan draf baru." }),
    };
  },
  describe: ({ order_code }, output) => `Status bayar ${order_code}${output ? `: ${STATE[output.payment]}` : ""}`,
});
