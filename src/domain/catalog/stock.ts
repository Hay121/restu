import { eq, sql } from "drizzle-orm";
import { products, stockMovements } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { BusinessError } from "../errors.ts";
import { lockProducts, type Product } from "./find.ts";

type StockLine = { productId: string; qty: number };
type Cause = { tenantId: string; orderId: string; actor: "agent" | "system" };

// Mengganti reservasi satu pesanan dari isi lama ke isi baru. Yang diubah hanya selisihnya.
export async function changeReservation(tx: Tx, cause: Cause, before: StockLine[], after: StockLine[]) {
  const oldQty = totalPerProduct(before);
  const newQty = totalPerProduct(after);

  const locked = await lockProducts(tx, [...new Set([...oldQty.keys(), ...newQty.keys()])]);
  requireStock(locked, before, after);
  for (const product of locked) {
    const delta = (newQty.get(product.id) ?? 0) - (oldQty.get(product.id) ?? 0);
    if (delta === 0) continue;
    await tx.update(products).set({ reserved: sql`${products.reserved} + ${delta}` }).where(eq(products.id, product.id));
    await recordMovement(tx, cause, { productId: product.id, delta, reason: delta > 0 ? "reserve" : "release" });
  }
}

// Reservasi milik pesanan ini sendiri (before) boleh dipakai lagi. Dipanggil sebelum pemilik ditanya, lalu sekali lagi
// sesudah barisnya dikunci, karena stoknya bisa diambil pelanggan lain di antara keduanya.
export function requireStock(goods: Product[], before: StockLine[], after: StockLine[]) {
  const own = totalPerProduct(before);
  const wanted = totalPerProduct(after);
  for (const { id, name, stock, reserved } of goods) {
    const asked = wanted.get(id) ?? 0;
    const available = stock - reserved + (own.get(id) ?? 0);
    if (asked > available) throw new BusinessError("OUT_OF_STOCK", `${name}: diminta ${asked}, tersedia ${available}.`);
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

// Barang dari pesanan lunas yang batal dikirim.
export async function returnToStock(tx: Tx, cause: Cause, lines: StockLine[]) {
  const returned = totalPerProduct(lines);
  await lockProducts(tx, [...returned.keys()]);
  for (const [productId, qty] of returned) {
    await tx.update(products).set({ stock: sql`${products.stock} + ${qty}` }).where(eq(products.id, productId));
    await recordMovement(tx, cause, { productId, delta: qty, reason: "refund" });
  }
}

async function recordMovement(
  tx: Tx,
  { tenantId, orderId, actor }: Cause,
  movement: { productId: string; delta: number; reason: "reserve" | "release" | "sale" | "refund" },
) {
  await tx.insert(stockMovements).values({ tenantId, ...movement, refType: "order", refId: orderId, actor });
}

// Satu produk bisa muncul di dua baris pesanan dengan catatan berbeda, misalnya digiling dan biji utuh.
export function totalPerProduct(lines: StockLine[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const { productId, qty } of lines) totals.set(productId, (totals.get(productId) ?? 0) + qty);
  return totals;
}
