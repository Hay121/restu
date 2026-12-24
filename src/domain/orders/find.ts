import { and, asc, desc, eq, inArray, notInArray, type SQL } from "drizzle-orm";
import { orderItems, orders } from "../../db/schema.ts";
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
  const items = await tx
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, rows.map((order) => order.id)))
    .orderBy(asc(orderItems.name));
  return rows.map((order) => ({ ...order, items: items.filter((item) => item.orderId === order.id) }));
}
