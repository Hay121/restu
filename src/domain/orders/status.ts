import { and, eq, inArray } from "drizzle-orm";
import { orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

type Order = typeof orders.$inferSelect;
type Status = Order["status"];

// Perpindahan status yang sah (PRD §5.3): status tujuan, lalu status asal yang boleh menuju ke sana.
const ALLOWED_FROM = {
  awaiting_payment: ["draft"],
  paid: ["awaiting_payment"],
  processing: ["paid"],
  shipped: ["processing"],
  delivered: ["processing", "shipped"],
  cancelled: ["draft", "awaiting_payment"],
  refunded: ["paid", "processing", "shipped", "delivered"],
} satisfies Partial<Record<Status, Status[]>>;

// Memeriksa status lama dan menulis yang baru dalam satu perintah basis data. Bila dua proses datang
// bersamaan, hanya satu yang mendapat pesanannya; yang lain mendapat null dan tidak boleh berbuat apa-apa.
export async function moveOrder(
  tx: Tx,
  orderId: string,
  to: keyof typeof ALLOWED_FROM,
  expiresAt: Date | null = null,
): Promise<Order | null> {
  const [order] = await tx
    .update(orders)
    .set({ status: to, expiresAt })
    .where(and(eq(orders.id, orderId), inArray(orders.status, ALLOWED_FROM[to])))
    .returning();
  return order ?? null;
}

// Kurirnya batal, jadi pesanannya kembali menunggu dikirim. Sengaja tidak masuk daftar di atas: kalau "paid" boleh dicapai dari
// processing, kabar pembayaran yang datang dua kali akan memundurkan pesanan yang sudah dikemas.
export async function reopenOrder(tx: Tx, orderId: string) {
  await tx.update(orders).set({ status: "paid" }).where(and(eq(orders.id, orderId), inArray(orders.status, ["processing", "shipped"])));
}
