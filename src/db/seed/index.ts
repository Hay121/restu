import * as table from "../schema.ts";
import type { Tx } from "../tenant.ts";
import { buildDemoStore, type SeedOptions } from "./build.ts";

export type { SeedOptions };

// Mengisi satu toko demo. Dipanggil di dalam withTenant(options.tenantId, ...).
export async function seedDemoStore(tx: Tx, options: SeedOptions) {
  const store = buildDemoStore(options);
  await tx.insert(table.tenants).values(store.tenant);
  await tx.insert(table.mandates).values(store.mandate);
  await tx.insert(table.mandateVersions).values(store.mandate);
  await tx.insert(table.products).values(store.products);
  await tx.insert(table.stockMovements).values(store.movements);
  await tx.insert(table.customers).values(store.customers);
  await tx.insert(table.orders).values(store.orders);
  await tx.insert(table.orderItems).values(store.orderItems);
  await tx.insert(table.payments).values(store.payments);
  await tx.insert(table.shipments).values(store.shipments);
  return { slug: store.tenant.slug };
}
