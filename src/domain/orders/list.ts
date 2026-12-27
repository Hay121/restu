import { and, asc, count, desc, eq, inArray, lte, sql, type SQL } from "drizzle-orm";
import { customers, ORDER_STATUSES, orderItems, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

const ORDERS_SHOWN = 100;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type OrderRow = Awaited<ReturnType<typeof listStoreOrders>>[number];

// Pesanan di seluruh toko untuk pemilik, terbaru di atas. status atau customerId yang null berarti semuanya.
export async function listStoreOrders(tx: Tx, status: OrderStatus | null, customerId: string | null = null) {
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
    .where(and(status ? eq(orders.status, status) : undefined, customerId ? eq(orders.customerId, customerId) : undefined))
    .orderBy(desc(orders.createdAt))
    .limit(ORDERS_SHOWN);
  const goodsOf = await readGoods(tx, rows.map(({ id }) => id));
  return rows.map(({ id, ...order }) => ({ ...order, goods: goodsOf(id) }));
}

// Banyaknya pesanan per status, beserta pesanannya, terbaru di atas. Dibaca per status, supaya tagihan lama tidak terdesak oleh
// seratus pesanan lain yang lebih baru. statuses yang null berarti semuanya.
export async function listOrdersByStatus(tx: Tx, statuses: OrderStatus[] | null) {
  const totals = await countOrders(tx);
  const found: OrderRow[] = [];
  for (const { status } of totals) {
    if (!statuses || statuses.includes(status)) found.push(...(await listStoreOrders(tx, status)));
  }
  return { totals, orders: found.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()) };
}

type Search = { statuses?: OrderStatus[]; createdBefore?: Date; customerName?: string; after?: string; limit: number };

// Pencarian untuk misi: menurut status, umur, dan nama pelanggan, dari yang paling lama. matched: jumlah semua yang cocok.
// after: kode pesanan terakhir yang sudah dibaca. Hitungan "lewati sepuluh" bisa melewatkan pesanan, karena daftarnya
// menyusut begitu ada yang dibayar.
export async function searchOrders(tx: Tx, { statuses, createdBefore, customerName, after, limit }: Search) {
  const isWanted = and(
    statuses && inArray(orders.status, statuses),
    createdBefore && lte(orders.createdAt, createdBefore),
    customerName ? sql`position(lower(${customerName}) in lower(${customers.displayName})) > 0` : undefined,
  );
  const isUnread = after ? sql`(${orders.createdAt}, ${orders.code}) > (select last.created_at, last.code from ${orders} as last where last.code = ${after})` : undefined;
  const ofCustomer = and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId));
  const countOf = async (condition: SQL | undefined) =>
    (await tx.select({ total: count() }).from(orders).innerJoin(customers, ofCustomer).where(condition))[0]?.total ?? 0;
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
    .where(and(isWanted, isUnread))
    .orderBy(asc(orders.createdAt), asc(orders.code))
    .limit(limit);
  const goodsOf = await readGoods(tx, rows.map(({ id }) => id));
  return {
    matched: await countOf(isWanted),
    remaining: (await countOf(and(isWanted, isUnread))) - rows.length,
    orders: rows.map(({ id, ...order }) => ({ ...order, goods: goodsOf(id) })),
  };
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
