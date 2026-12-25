import { and, asc, count, desc, eq, inArray, lte, sql } from "drizzle-orm";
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
  const goodsOf = await readGoods(tx, rows.map(({ id }) => id));
  return rows.map(({ id, ...order }) => ({ ...order, goods: goodsOf(id) }));
}

type Search = { statuses?: OrderStatus[]; createdBefore?: Date; customerName?: string; skip: number; limit: number };

// Pencarian untuk misi: menurut status, umur, dan nama pelanggan, dari yang paling lama. matched: jumlah semua yang cocok.
export async function searchOrders(tx: Tx, { statuses, createdBefore, customerName, skip, limit }: Search) {
  const isWanted = and(
    statuses && inArray(orders.status, statuses),
    createdBefore && lte(orders.createdAt, createdBefore),
    customerName ? sql`position(lower(${customerName}) in lower(${customers.displayName})) > 0` : undefined,
  );
  const ofCustomer = and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId));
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
    .innerJoin(customers, ofCustomer)
    .where(isWanted)
    .orderBy(asc(orders.createdAt), asc(orders.code))
    .limit(limit)
    .offset(skip);
  const [found] = await tx.select({ matched: count() }).from(orders).innerJoin(customers, ofCustomer).where(isWanted);
  const goodsOf = await readGoods(tx, rows.map(({ id }) => id));
  return { matched: found?.matched ?? 0, orders: rows.map(({ id, ...order }) => ({ ...order, goods: goodsOf(id) })) };
}

// Isi tiap pesanan dalam satu baris, misalnya "2 Halimun 200 g, 1 Keripik Talas".
async function readGoods(tx: Tx, orderIds: string[]) {
  const items = await tx
    .select({ orderId: orderItems.orderId, name: orderItems.name, qty: orderItems.qty })
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(asc(orderItems.name));
  return (orderId: string) => items.filter((item) => item.orderId === orderId).map(({ qty, name }) => `${qty} ${name}`).join(", ");
}

// Banyaknya pesanan per status, menurut urutan perjalanan pesanan. Status yang kosong tidak ikut.
export async function countOrders(tx: Tx) {
  const totals = await tx.select({ status: orders.status, total: count() }).from(orders).groupBy(orders.status);
  return ORDER_STATUSES.flatMap((status) => totals.find((row) => row.status === status) ?? []);
}
