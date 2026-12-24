import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { customers, ORDER_STATUSES, orderItems, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

const ORDERS_SHOWN = 100;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type OrderRow = Awaited<ReturnType<typeof listStoreOrders>>[number];

// Pesanan di seluruh toko untuk pemilik, terbaru di atas. status null berarti semuanya.
export async function listStoreOrders(tx: Tx, status: OrderStatus | null) {
  const rows = await tx
    .select({
      id: orders.id,
      code: orders.code,
      status: orders.status,
      totalIdr: orders.totalIdr,
      createdAt: orders.createdAt,
      customerName: customers.displayName,
    })
    .from(orders)
    .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
    .where(status ? eq(orders.status, status) : undefined)
    .orderBy(desc(orders.createdAt))
    .limit(ORDERS_SHOWN);
  const items = await tx
    .select({ orderId: orderItems.orderId, name: orderItems.name, qty: orderItems.qty })
    .from(orderItems)
    .where(inArray(orderItems.orderId, rows.map(({ id }) => id)))
    .orderBy(asc(orderItems.name));
  return rows.map(({ id, ...order }) => ({
    ...order,
    goods: items.filter(({ orderId }) => orderId === id).map(({ qty, name }) => `${qty} ${name}`).join(", "),
  }));
}

// Banyaknya pesanan per status, menurut urutan perjalanan pesanan. Status yang kosong tidak ikut.
export async function countOrders(tx: Tx) {
  const totals = await tx.select({ status: orders.status, total: count() }).from(orders).groupBy(orders.status);
  return ORDER_STATUSES.flatMap((status) => totals.find((row) => row.status === status) ?? []);
}
