import { z } from "zod";
import { findCustomer } from "../../domain/customers/find.ts";
import { BusinessError } from "../../domain/errors.ts";
import { cancelOrder as cancel } from "../../domain/orders/cancel.ts";
import { findOrder, listOrderItems } from "../../domain/orders/find.ts";
import { findLatestPayment } from "../../domain/payments/bill.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatAge } from "../../lib/time.ts";
import { cancelRule } from "../policy/rules.ts";
import { goodsLine } from "./card-lines.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

type Outcome = { order_code: string; status: "cancelled"; note?: string };

export const cancelOrder = defineTool({
  name: "cancel_order",
  label: "Batalkan pesanan",
  description:
    "Membatalkan pesanan yang belum dibayar: tagihannya ditutup dan stoknya dilepas. Pakai hanya bila pelanggan atau pemilik memintanya. " +
    "Pesanan yang sudah dibayar tidak lewat sini, tetapi lewat issue_refund.",
  input: z.object({ reason, order_code: orderCode }),
  risk: "write_internal",
  scopes: ["customer", "mission"],
  source: "basis data",
  async load(tx, { order_code: code }, ctx) {
    const order = await findOrder(tx, code, reachOf(ctx));
    return {
      order,
      items: await listOrderItems(tx, order.id),
      bill: order.status === "awaiting_payment" ? await findLatestPayment(tx, order.id) : null,
      customerName: (await findCustomer(tx, order.customerId)).displayName,
    };
  },
  rule: ({ facts: { order } }) => cancelRule(order),
  card: ({ facts: { order, items, bill, customerName }, ctx }) => ({
    title: `Batalkan pesanan ${order.code}`,
    button: "Batalkan pesanan",
    risk: "sedang",
    undo: "Tidak bisa dibuka lagi, tetapi pelanggannya bisa memesan ulang.",
    impact: [
      ...(ctx.serving ? [] : [{ label: "Pelanggan", after: customerName }]), // Selain di misi, kartunya sudah menyebutnya.
      goodsLine(items),
      { label: "Total", after: `${formatRupiah(order.totalIdr)}, belum dibayar` },
      ...(bill ? [{ label: "Tagihan", after: "Ditutup, tautan bayarnya tidak berlaku lagi" }] : []),
      { label: "Stok", after: "Barangnya bisa dijual lagi" },
    ],
    evidence: [`Dipesan ${formatAge(order.createdAt, ctx.now)}`],
    form: null,
  }),
  // Pembayarannya bisa sudah masuk ke penyedianya tanpa sempat dikabarkan ke toko.
  callOut: async ({ facts: { bill } }) => bill && (bill.status === "paid" ? "paid" : paymentProvider(bill.provider).getStatus(bill)),
  async run(tx, { facts: { order }, external: billState, ctx: { tenantId, serving, approvalId } }): Promise<Outcome> {
    if (billState === "paid") {
      throw new BusinessError("ALREADY_PAID", `${order.code} ternyata sudah dibayar. Panggil check_payment_status supaya tercatat, lalu ajukan issue_refund bila tetap ingin dibatalkan.`);
    }
    const why = serving ? "diminta pelanggan" : "diperintahkan pemilik";
    if (!(await cancel(tx, { tenantId, orderId: order.id, actor: "agent", why, approvalId }))) {
      throw new BusinessError("ORDER_CHANGED", `Keadaan ${order.code} baru saja berubah. Periksa dengan check_payment_status sebelum mencoba lagi.`);
    }
    return {
      order_code: order.code,
      status: "cancelled",
      ...(!serving && { note: "Pelanggannya belum diberi tahu. Sebut itu di laporanmu." }),
    };
  },
  describe: ({ order_code: code }, output) => (output ? `${code} dibatalkan` : `Membatalkan ${code}`),
});
