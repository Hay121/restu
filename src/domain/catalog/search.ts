import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { products } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

export const MAX_RESULTS = 5;

// Mengurutkan produk menurut banyaknya kata pencarian yang ada di nama atau SKU-nya.
// Harga modal sengaja tidak dibaca, jadi tidak mungkin sampai ke agen atau pelanggan.
export async function searchProducts(tx: Tx, query: string) {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);
  if (words.length === 0) return [];

  const searchable = sql`lower(${products.name} || ' ' || ${products.sku})`;
  const matches = sql.join(words.map((word) => sql`(position(${word} in ${searchable}) > 0)::int`), sql` + `);
  return tx
    .select({
      sku: products.sku,
      name: products.name,
      priceIdr: products.priceIdr,
      available: sql<number>`${products.stock} - ${products.reserved}`,
      constraints: products.constraints,
    })
    .from(products)
    .where(and(eq(products.isActive, true), gt(matches, 0)))
    .orderBy(desc(matches), asc(products.name))
    .limit(MAX_RESULTS);
}
