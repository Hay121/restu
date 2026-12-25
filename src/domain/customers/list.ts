import { and, asc, count, desc, eq, max, ne, notInArray } from "drizzle-orm";
import { conversations, customers, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listStoreOrders } from "../orders/list.ts";

const CUSTOMERS_SHOWN = 100;

export type CustomerRow = Awaited<ReturnType<typeof listCustomers>>["rows"][number];
export type CustomerProfile = NonNullable<Awaited<ReturnType<typeof readCustomer>>>;

// Pelanggan toko, yang belanjanya paling banyak di atas. total: semuanya, termasuk yang tidak muat di daftarnya.
export async function listCustomers(tx: Tx) {
  const [all] = await tx.select({ total: count() }).from(customers);
  const rows = await tx
    .select({ id: customers.id, name: customers.displayName, isBlocked: customers.isBlocked, orderCount: customers.orderCount, totalSpentIdr: customers.totalSpentIdr })
    .from(customers)
    .orderBy(desc(customers.totalSpentIdr), asc(customers.displayName))
    .limit(CUSTOMERS_SHOWN);
  // Sama dengan order_count, draf dan pesanan yang batal tidak dihitung.
  const latest = await tx
    .select({ customerId: orders.customerId, at: max(orders.createdAt) })
    .from(orders)
    .where(notInArray(orders.status, ["draft", "cancelled"]))
    .groupBy(orders.customerId);
  const lastOrderOf = new Map(latest.map(({ customerId, at }) => [customerId, at]));
  return { total: all?.total ?? 0, rows: rows.map((row) => ({ ...row, lastOrderAt: lastOrderOf.get(row.id) ?? null })) };
}

// Satu pelanggan beserta pesanannya. null bila tidak ada di toko ini.
export async function readCustomer(tx: Tx, id: string) {
  const [customer] = await tx.select().from(customers).where(eq(customers.id, id));
  if (!customer) return null;
  const isOpen = and(eq(conversations.customerId, id), ne(conversations.status, "closed"));
  const [conversation] = await tx.select({ id: conversations.id }).from(conversations).where(isOpen);
  const { displayName: name, phone, address, isBlocked, orderCount, totalSpentIdr } = customer;
  return { id, name, phone, address, isBlocked, orderCount, totalSpentIdr, conversationId: conversation?.id ?? null, orders: await listStoreOrders(tx, null, id) };
}
