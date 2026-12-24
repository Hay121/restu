import { and, asc, eq, inArray } from "drizzle-orm";
import { products } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { BusinessError } from "../errors.ts";

export type Product = typeof products.$inferSelect;

// Melengkapi setiap barang yang diminta dengan produknya di katalog.
export async function attachProducts<Item extends { sku: string }>(tx: Tx, items: Item[]): Promise<(Item & { product: Product })[]> {
  const skus = items.map((item) => item.sku);
  const rows = await tx.select().from(products).where(and(inArray(products.sku, skus), eq(products.isActive, true)));
  return items.map((item) => {
    const product = rows.find((row) => row.sku === item.sku);
    if (!product) throw new BusinessError("UNKNOWN_SKU", `SKU ${item.sku} tidak ada di katalog. Cari dulu produknya.`);
    return { ...item, product };
  });
}

// Baris dikunci berurutan menurut id. Dua transaksi yang mengunci barang yang sama dengan urutan
// berbeda saling menunggu sampai PostgreSQL membatalkan salah satunya; urutan yang tetap mencegahnya.
export function lockProducts(tx: Tx, ids: string[]): Promise<Product[]> {
  return tx.select().from(products).where(inArray(products.id, ids)).orderBy(asc(products.id)).for("no key update");
}
