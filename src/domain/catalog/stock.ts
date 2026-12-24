import { eq, sql } from "drizzle-orm";
import { products, stockMovements } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { BusinessError } from "../errors.ts";
import { lockProducts } from "./find.ts";

type StockLine = { productId: string; qty: number };
type Cause = { tenantId: string; orderId: string; actor: "agent" | "system" };

// Mengganti reservasi satu pesanan dari isi lama ke isi baru. Yang diubah hanya selisihnya.
export async function changeReservation(tx: Tx, cause: Cause, before: StockLine[], after: StockLine[]) {
  const oldQty = totalPerProduct(before);
  const newQty = totalPerProduct(after);

  for (const product of await lockProducts(tx, [...new Set([...oldQty.keys(), ...newQty.keys()])])) {
    const own = oldQty.get(product.id) ?? 0;
    const wanted = newQty.get(product.id) ?? 0;
    if (wanted === own) continue;

    const available = product.stock - product.reserved + own; // Reservasi milik pesanan ini sendiri boleh dipakai lagi.
    if (wanted > available) {
      throw new BusinessError("OUT_OF_STOCK", `${product.name}: diminta ${wanted}, tersedia ${available}.`);
    }
    const delta = wanted - own;
    await tx.update(products).set({ reserved: sql`${products.reserved} + ${delta}` }).where(eq(products.id, product.id));
    await recordMovement(tx, cause, { productId: product.id, delta, reason: delta > 0 ? "reserve" : "release" });
  }
}

// Pesanan lunas: barang yang tadinya hanya direservasi sekarang benar-benar keluar dari stok.
export async function turnReservationIntoSale(tx: Tx, cause: Cause, lines: StockLine[]) {
  const sold = totalPerProduct(lines);
  await lockProducts(tx, [...sold.keys()]);

  for (const [productId, qty] of sold) {
    await tx
      .update(products)
      .set({ stock: sql`${products.stock} - ${qty}`, reserved: sql`${products.reserved} - ${qty}` })
      .where(eq(products.id, productId));
    await recordMovement(tx, cause, { productId, delta: -qty, reason: "release" });
    await recordMovement(tx, cause, { productId, delta: -qty, reason: "sale" });
  }
}

async function recordMovement(
  tx: Tx,
  { tenantId, orderId, actor }: Cause,
  movement: { productId: string; delta: number; reason: "reserve" | "release" | "sale" },
) {
  await tx.insert(stockMovements).values({ tenantId, ...movement, refType: "order", refId: orderId, actor });
}

// Satu produk bisa muncul di dua baris pesanan dengan catatan berbeda, misalnya digiling dan biji utuh.
function totalPerProduct(lines: StockLine[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const { productId, qty } of lines) totals.set(productId, (totals.get(productId) ?? 0) + qty);
  return totals;
}
