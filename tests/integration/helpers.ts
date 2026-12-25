import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { closePool } from "@/db/client";
import { connect } from "@/db/connect";
import { customers, mandates, products, tenants } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { withTenant } from "@/db/tenant";

// Pemilik tabel, hanya untuk memeriksa susunan basis data dan membersihkan data uji.
export const owner = connect(process.env.TEST_DIRECT_DATABASE_URL ?? "", 2);

export type Store = { id: string; productId: string; customerId: string };

export async function createStore(name: string, expiresAt = new Date(Date.now() + 3_600_000)): Promise<Store> {
  const store = { id: randomUUID(), productId: randomUUID(), customerId: randomUUID() };
  await withTenant(store.id, async (tx) => {
    await tx.insert(tenants).values({
      id: store.id,
      name,
      slug: `uji-${store.id}`,
      kind: "sandbox",
      ownerName: "Pemilik Uji",
      originPostalCode: "16122",
      originAddress: "Jl. Contoh No. 1",
      expiresAt,
    });
    await tx.insert(mandates).values({ tenantId: store.id, version: 1, settings: DEFAULT_MANDATE, updatedBy: "uji" });
    await tx.insert(products).values({
      tenantId: store.id,
      id: store.productId,
      sku: "UJI-1",
      name: `Produk ${name}`,
      priceIdr: 10_000,
      costIdr: 6_000,
      weightGram: 100,
      stock: 5,
    });
    await tx.insert(customers).values({
      tenantId: store.id,
      id: store.customerId,
      displayName: `Pelanggan ${name}`,
      phone: "0812-0000-0000",
      channel: "sim",
      channelUserId: "uji-1",
    });
  });
  return store;
}

// Pemegang hak penuh atas basis datanya bisa mematikan penjaga catatan audit dulu. Hanya berlaku di transaksi ini.
export const unguarded = (change: (tx: TransactionSql) => Promise<unknown>) =>
  owner.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await change(tx);
  });

export async function cleanUp(...stores: { id: string }[]) {
  if (stores.length > 0) await owner`delete from tenants where id in ${owner(stores.map((store) => store.id))}`;
  await owner.end();
  await closePool();
}
