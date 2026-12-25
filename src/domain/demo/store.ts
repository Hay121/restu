import { and, asc, desc, eq, sql } from "drizzle-orm";
import { conversations, customers, orders, products, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { formatAge } from "../../lib/time.ts";
import { FIRST_SCENARIO } from "./scenarios.ts";

export type StoreContents = Awaited<ReturnType<typeof readStoreContents>>;

// Toko pada sesi ini, dan pelanggan yang ditampilkan saat panggung dibuka: yang terakhir menulis, atau pemeran
// teks cepat pertama. null bila tokonya sudah terhapus.
export async function openDemoStore(tx: Tx) {
  const [saved] = await tx
    .select({ name: tenants.name, ownerName: tenants.ownerName, slug: tenants.slug, expiresAt: tenants.expiresAt, kind: tenants.kind })
    .from(tenants);
  if (!saved) return null;
  const { kind, ...store } = saved;
  const [lastChat] = await tx
    .select({ customerId: conversations.customerId })
    .from(conversations)
    .orderBy(sql`${conversations.lastCustomerMessageAt} desc nulls last`)
    .limit(1);
  const [firstRole] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, FIRST_SCENARIO.customer));
  return { ...store, isShared: kind === "judge", customerId: lastChat?.customerId ?? firstRole?.id ?? "" };
}

// Pesanan, katalog, dan pelanggan di bawah panggung. Harga modal, telepon, dan alamat tidak ikut dibaca karena
// tidak ditampilkan.
export async function readStoreContents(tx: Tx) {
  const now = new Date();
  const savedOrders = await tx
    .select({
      code: orders.code,
      status: orders.status,
      totalIdr: orders.totalIdr,
      createdAt: orders.createdAt,
      customerName: customers.displayName,
    })
    .from(orders)
    .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
    .orderBy(desc(orders.createdAt));
  return {
    orders: savedOrders.map(({ createdAt, ...order }) => ({ ...order, age: formatAge(createdAt, now) })),
    products: await tx
      .select({ sku: products.sku, name: products.name, priceIdr: products.priceIdr, stock: products.stock, reserved: products.reserved })
      .from(products)
      .orderBy(asc(products.name)),
    customers: await tx
      .select({
        id: customers.id,
        name: customers.displayName,
        orderCount: customers.orderCount,
        totalSpentIdr: customers.totalSpentIdr,
      })
      .from(customers)
      .orderBy(desc(customers.totalSpentIdr), asc(customers.displayName)),
  };
}
