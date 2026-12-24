import { and, asc, desc, eq } from "drizzle-orm";
import { customers, orders, products, tenants } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";

// Isi halaman /demo. Harga modal, telepon, dan alamat tidak ikut dibaca karena tidak ditampilkan.
export function readDemoStore(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const [store] = await tx
      .select({ name: tenants.name, slug: tenants.slug, ownerName: tenants.ownerName, expiresAt: tenants.expiresAt })
      .from(tenants);
    if (!store) return null;

    return {
      store,
      orders: await tx
        .select({
          code: orders.code,
          status: orders.status,
          totalIdr: orders.totalIdr,
          createdAt: orders.createdAt,
          customerName: customers.displayName,
        })
        .from(orders)
        .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
        .orderBy(desc(orders.createdAt)),
      products: await tx
        .select({
          sku: products.sku,
          name: products.name,
          priceIdr: products.priceIdr,
          stock: products.stock,
          reserved: products.reserved,
        })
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
  });
}

export type DemoStore = NonNullable<Awaited<ReturnType<typeof readDemoStore>>>;
