import { and, eq } from "drizzle-orm";
import { orders, payments, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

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

export async function findSimulatedBillOf(tx: Tx, orderCode: string): Promise<string | null> {
  const [bill] = await tx
    .select({ providerRef: payments.providerRef })
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .where(and(eq(orders.code, orderCode), eq(payments.provider, "mock"), eq(payments.status, "pending")));
  return bill?.providerRef ?? null;
}

// Tombol "Bayar" di halaman simulasi hanya mengubah catatan di sisi penyedia, seperti pelanggan yang membayar di halaman
// penyedia nyata. Pesanannya dilunasi sesudah penyedianya ditanya (agent/runtime/inbox.ts).
// false: tagihannya sudah dibayar, diganti, atau dibatalkan.
export async function paySimulatedBill(tx: Tx, providerRef: string): Promise<boolean> {
  const paid = await tx
    .update(payments)
    .set({ raw: { mock_status: "paid" } })
    .where(and(isSimulated(providerRef), eq(payments.status, "pending")))
    .returning({ id: payments.id });
  return paid.length > 0;
}
