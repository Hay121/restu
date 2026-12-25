import { z } from "zod";
import { ORDER_STATUSES } from "../../db/schema.ts";
import { contactProblem, readContacts } from "../../domain/orders/contacts.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { searchOrders, type OrderStatus } from "../../domain/orders/list.ts";
import { addHours, hoursSince } from "../../lib/time.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

const SHOWN = 10; // Hasil tool dijaga sekitar 2 KB (PRD §5.4).

export const STATUS_TEXT: Record<OrderStatus, string> = {
  draft: "draf",
  awaiting_payment: "belum dibayar",
  paid: "lunas",
  processing: "disiapkan",
  shipped: "dikirim",
  delivered: "sampai",
  cancelled: "dibatalkan",
  refunded: "dananya dikembalikan",
};

type FoundOrder = {
  order_code: string;
  customer: string;
  status: OrderStatus;
  goods: string;
  total_idr: number;
  created_hours_ago: number;
  last_messaged_hours_ago?: number;
  cannot_message?: string;
};
export type FoundOrders = { orders: FoundOrder[]; matched: number; remaining: number };

export const queryOrders = defineTool({
  name: "query_orders",
  label: "Kueri pesanan",
  description:
    `Mencari pesanan di seluruh toko, dari yang paling lama. Paling banyak ${SHOWN} sekali panggil; remaining berisi jumlah yang belum tampil, dan bisa diambil dengan after. ` +
    "Status awaiting_payment berarti belum tercatat lunas di toko, jadi pastikan dengan check_payment_status sebelum menagih. " +
    "last_messaged_hours_ago: kapan toko terakhir menghubungi pemesannya lebih dulu, soal pesanannya yang mana pun. cannot_message: sebab ia tidak boleh dihubungi.",
  input: z.object({
    reason,
    status: z.array(z.enum(ORDER_STATUSES)).min(1).max(ORDER_STATUSES.length).optional().describe("Kosongkan untuk semua status."),
    older_than_hours: z.number().int().min(1).max(8_760).optional().describe("Hanya pesanan yang dibuat lebih dari sekian jam lalu."),
    customer_name: z.string().trim().min(2).max(60).optional().describe("Sebagian nama pelanggan."),
    after: orderCode.optional().describe("Kode pesanan terakhir yang sudah kamu baca, untuk mengambil sisanya."),
  }),
  risk: "read",
  scopes: ["mission"],
  source: "basis data",
  async run(tx, { input: { status, older_than_hours: hours, customer_name: customerName, after }, ctx: { now } }): Promise<FoundOrders> {
    if (after) await findOrder(tx, after, "whole_store");
    const createdBefore = hours === undefined ? undefined : addHours(now, -hours);
    const { matched, remaining, orders } = await searchOrders(tx, { statuses: status, createdBefore, customerName, after, limit: SHOWN });
    const contacts = await readContacts(tx, orders.map(({ code }) => code));
    return {
      orders: orders.map((order) => {
        const contact = contacts.get(order.code);
        const problem = contact && contactProblem(contact);
        return {
          order_code: order.code,
          customer: order.customerName,
          status: order.status,
          goods: order.goods,
          total_idr: order.totalIdr,
          created_hours_ago: hoursSince(order.createdAt, now),
          ...(contact?.lastMessagedAt && { last_messaged_hours_ago: hoursSince(contact.lastMessagedAt, now) }),
          ...(problem && { cannot_message: problem }),
        };
      }),
      matched,
      remaining,
    };
  },
  describe({ status, older_than_hours: hours, customer_name: name }, output) {
    const wanted = [
      "Mencari pesanan",
      status && `yang ${status.map((one) => STATUS_TEXT[one]).join(" atau ")}`,
      name && `atas nama ${name}`,
      hours && `lebih dari ${hours} jam`,
    ];
    return `${wanted.filter(Boolean).join(" ")}${output ? `: ${output.matched} ditemukan` : ""}`;
  },
});
