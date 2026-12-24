import { z } from "zod";
import { findCustomerOrder, listOrderItems } from "../../domain/orders/find.ts";
import { billingProblem, createBill } from "../../domain/payments/bill.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { env } from "../../lib/env.ts";
import { formatRupiah } from "../../lib/money.ts";
import { addHours, formatWib } from "../../lib/time.ts";
import { orderRule } from "../policy/rules.ts";
import { destinationLine, goodsLine } from "./card-lines.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

export const createPaymentLink = defineTool({
  name: "create_payment_link",
  label: "Buat tagihan",
  description:
    "Membuat tagihan untuk draf pesanan yang sudah lengkap. Pakai begitu barang, jumlah, tujuan, dan ongkirnya jelas. " +
    "Sesudah ini kirim ringkasannya dengan send_customer_message dan isi payment_link_for; boleh di giliran yang sama.",
  input: z.object({ reason, order_code: orderCode }),
  risk: "money_in",
  scopes: ["customer"],
  source: "pembayaran",
  async load(tx, { order_code: code }, { customerId, now }) {
    const order = await findCustomerOrder(tx, { code, customerId });
    return { ...order, items: await listOrderItems(tx, order.id), billExpiresAt: addHours(now, env().INVOICE_TTL_HOURS) };
  },
  rule: ({ facts: order, ctx }) =>
    orderRule({ valueIdr: order.subtotalIdr + order.shippingCostIdr, discountPct: order.discountPct, problem: billingProblem(order) }, ctx.mandate),
  card: ({ facts: order }) => ({
    title: `Tagih ${formatRupiah(order.totalIdr)} untuk pesanan ${order.code}`,
    button: "Buat tagihan",
    risk: "sedang",
    undo: "Bisa dibatalkan sebelum dibayar.",
    impact: [
      goodsLine(order.items),
      ...(order.shipping ? [destinationLine({ recipient: order.shipping.recipient, ...order.shipping.address })] : []),
      ...(order.discountPct > 0 ? [{ label: "Diskon", after: `${order.discountPct}% (${formatRupiah(order.discountIdr)})` }] : []),
      { label: "Tagihan", after: `${formatRupiah(order.totalIdr)}, termasuk ongkir ${formatRupiah(order.shippingCostIdr)}` },
    ],
    evidence: [],
    form: null,
  }),
  async callOut({ facts: order }) {
    return paymentProvider(env().PAYMENT_PROVIDER).createLink({
      orderCode: order.code,
      amountIdr: order.totalIdr,
      expiresAt: order.billExpiresAt,
      // Dari pesanannya, bukan dari panggilannya: model yang mencoba lagi mendapat tautan yang sama.
      idemKey: `${order.id}:${order.totalIdr}`,
    });
  },
  async run(tx, { facts: order, external: link, ctx }) {
    await createBill(tx, {
      tenantId: ctx.tenantId,
      orderId: order.id,
      amountIdr: order.totalIdr,
      expiresAt: order.billExpiresAt,
      provider: env().PAYMENT_PROVIDER,
      ...link,
    });
    return {
      ...(env().PAYMENT_PROVIDER === "mock" && { simulated: true }),
      order_code: order.code,
      total_idr: order.totalIdr,
      pay_before: formatWib(order.billExpiresAt),
    };
  },
  describe: ({ order_code }, output) =>
    `Tagihan ${order_code}${output ? ` sebesar ${formatRupiah(output.total_idr)}, berlaku sampai ${output.pay_before}` : ""}`,
});
