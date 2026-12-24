import { and, eq } from "drizzle-orm";
import { orders, payments, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { markPaid } from "./bill.ts";

const isSimulated = (providerRef: string) => and(eq(payments.provider, "mock"), eq(payments.providerRef, providerRef));

export async function findSimulatedBill(tx: Tx, providerRef: string) {
  const [bill] = await tx
    .select({
      orderId: payments.orderId,
      status: payments.status,
      amountIdr: payments.amountIdr,
      orderCode: orders.code,
      storeName: tenants.name,
    })
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .innerJoin(tenants, eq(tenants.id, payments.tenantId))
    .where(isSimulated(providerRef));
  return bill ?? null;
}

// Tombol "Bayar" di halaman simulasi. Pesanan dilunasi lewat pintu yang sama dengan penyedia nyata (markPaid),
// jadi menekan dua kali atau membayar tagihan yang sudah dibatalkan tidak berpengaruh apa-apa.
export async function paySimulatedBill(tx: Tx, { tenantId, providerRef, now }: { tenantId: string; providerRef: string; now: Date }) {
  const bill = await findSimulatedBill(tx, providerRef);
  if (bill?.status !== "pending") return;
  const { changed } = await markPaid(tx, { tenantId, orderId: bill.orderId, now });
  // Catatan di sisi penyedia. Inilah yang dibaca check_payment_status.
  if (changed) await tx.update(payments).set({ raw: { mock_status: "paid" } }).where(isSimulated(providerRef));
}
