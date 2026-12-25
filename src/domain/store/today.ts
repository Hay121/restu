import { and, asc, count, eq, gte, inArray, min, notInArray, sum } from "drizzle-orm";
import { customers, orders, payments, refunds } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { startOfDay } from "../../lib/time.ts";
import { returnedIdr } from "../payments/refund.ts";

export type Today = Awaited<ReturnType<typeof readToday>>;

// Angka untuk nota hari ini di Beranda. Pesanan dan omzet dihitung sejak tengah malam WIB; yang menunggu dibayar dan yang
// siap dikirim dihitung semuanya, karena yang lama justru yang perlu dikejar.
export async function readToday(tx: Tx, now = new Date()) {
  const midnight = startOfDay(now);
  const [arrived] = await tx
    .select({ total: count() })
    .from(orders)
    .where(and(gte(orders.createdAt, midnight), notInArray(orders.status, ["draft", "cancelled"])));
  const [paid] = await tx
    .select({ amountIdr: sum(payments.amountIdr).mapWith(Number), refundedIdr: sum(returnedIdr).mapWith(Number) })
    .from(payments)
    .leftJoin(refunds, and(eq(refunds.tenantId, payments.tenantId), eq(refunds.paymentId, payments.id)))
    .where(and(eq(payments.status, "paid"), gte(payments.paidAt, midnight)));
  const [awaiting] = await tx
    .select({ count: count(), totalIdr: sum(orders.totalIdr).mapWith(Number), oldestAt: min(orders.createdAt) })
    .from(orders)
    .where(eq(orders.status, "awaiting_payment"));
  const toShip = await tx
    .select({ code: orders.code, customerName: customers.displayName })
    .from(orders)
    .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
    .where(inArray(orders.status, ["paid", "processing"]))
    .orderBy(asc(orders.createdAt));
  return {
    newOrders: arrived?.total ?? 0,
    incomeIdr: (paid?.amountIdr ?? 0) - (paid?.refundedIdr ?? 0), // Uang yang masuk, jadi termasuk ongkir.
    awaiting: { count: awaiting?.count ?? 0, totalIdr: awaiting?.totalIdr ?? 0, oldestAt: awaiting?.oldestAt ?? null },
    toShip,
  };
}
