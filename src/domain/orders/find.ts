import { and, asc, desc, eq, inArray, notInArray, type SQL } from "drizzle-orm";
import { orderItems, orders, payments, refunds } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { BusinessError } from "../errors.ts";

const RECENT_ORDERS = 5;

// INV-06: pesanan pelanggan lain diperlakukan sama dengan pesanan yang tidak ada.
export async function findCustomerOrder(tx: Tx, { code, customerId }: { code: string; customerId: string }) {
  const [order] = await tx.select().from(orders).where(and(eq(orders.code, code), eq(orders.customerId, customerId)));
  if (!order) throw new BusinessError("UNKNOWN_ORDER", `Pesanan ${code} tidak ada pada pelanggan ini.`);
  return order;
}

export const listOrderItems = (tx: Tx, orderId: string) =>
  tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.name));

export const listRecentOrders = (tx: Tx, customerId: string) => listOrders(tx, eq(orders.customerId, customerId));

export const listActiveOrders = (tx: Tx, customerId: string) =>
  listOrders(tx, and(eq(orders.customerId, customerId), notInArray(orders.status, ["delivered", "cancelled", "refunded"])));

async function listOrders(tx: Tx, condition: SQL | undefined) {
  const rows = await tx.select().from(orders).where(condition).orderBy(desc(orders.createdAt)).limit(RECENT_ORDERS);
  const ids = rows.map((order) => order.id);
  const items = await tx.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.name));
  const returned = await tx
    .select({ orderId: payments.orderId, amountIdr: refunds.amountIdr, items: refunds.items })
    .from(refunds)
    .innerJoin(payments, and(eq(payments.tenantId, refunds.tenantId), eq(payments.id, refunds.paymentId)))
    .where(inArray(payments.orderId, ids));
  return rows.map((order) => ({
    ...order,
    items: items.filter((item) => item.orderId === order.id),
    refund: returned.find(({ orderId }) => orderId === order.id) ?? null,
  }));
}
