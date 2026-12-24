import { asc, eq } from "drizzle-orm";
import { products } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { describeConstraints } from "../shipping/constraints.ts";

export type CatalogItem = Awaited<ReturnType<typeof listCatalog>>[number];

// Barang yang dijual, untuk pemilik. Yang tersedia dihitung seperti pada pencarian agen: stok di rak dikurangi yang sudah
// dipesan. Harga modalnya tidak diteruskan, karena tidak ditampilkan.
export async function listCatalog(tx: Tx) {
  const goods = await tx.select().from(products).where(eq(products.isActive, true)).orderBy(asc(products.name));
  return goods.map(({ sku, name, priceIdr, stock, reserved, lowStockThreshold, constraints }) => {
    const available = stock - reserved;
    const isRestricted = constraints.onlyService || constraints.onlyPostalPrefix;
    return {
      sku,
      name,
      priceIdr,
      available,
      reserved,
      lowStockThreshold,
      level: available <= 0 ? ("out" as const) : available < lowStockThreshold ? ("low" as const) : ("enough" as const),
      limits: isRestricted ? describeConstraints({ name, constraints }) : null,
    };
  });
}
