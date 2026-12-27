import { and, eq } from "drizzle-orm";
import { orders, payments, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { courierName } from "../../lib/courier.ts";
import { listOrderItems } from "../orders/find.ts";

const isSimulated = (providerRef: string) => and(eq(payments.provider, "mock"), eq(payments.providerRef, providerRef));

// Tagihan dan isinya. Pesanan bisa berubah sesudah tagihannya dibuat, jadi isinya hanya disebut selama jumlahnya masih cocok.
export async function findSimulatedBill(tx: Tx, providerRef: string) {
  const [found] = await tx
    .select({ status: payments.status, amountIdr: payments.amountIdr, order: orders, storeName: tenants.name })
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .innerJoin(tenants, eq(tenants.id, payments.tenantId))
    .where(isSimulated(providerRef));
  if (!found) return null;
  const { order, ...bill } = found;
  const { discountPct, discountIdr, shippingCostIdr, shipping } = order;
  const isCurrent = order.totalIdr === bill.amountIdr;
  const items = isCurrent ? await listOrderItems(tx, order.id) : [];
  return {
    ...bill,
    orderCode: order.code,
    goods: items.map(({ name, qty, note, unitPriceIdr }) => ({ name, qty, note, totalIdr: qty * unitPriceIdr })),
    ...(isCurrent ? { discountPct, discountIdr, shippingCostIdr } : { discountPct: 0, discountIdr: 0, shippingCostIdr: 0 }),
    delivery: isCurrent && shipping ? `Kurir ${courierName(shipping)}` : null,
  };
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
