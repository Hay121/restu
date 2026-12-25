import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { customers, orderItems, orders, payments, refunds } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { toCsv } from "../../lib/csv.ts";
import { addHours, formatDate, formatIsoDate, formatSheetTime, startOfDate } from "../../lib/time.ts";
import { BusinessError } from "../errors.ts";
import { returnedIdr } from "../payments/refund.ts";
import { withoutRefunded } from "../shipping/shipment.ts";

const MAX_DAYS = 31;
const BEST_SELLERS = 5;

// Tanggal menurut WIB, misalnya 2026-12-24. Hari pertama dan terakhirnya ikut dihitung.
export type DayRange = { from: string; to: string };
export type Sales = Awaited<ReturnType<typeof readSales>>;

export function dayRange(from: string | undefined, to: string | undefined, now: Date): DayRange {
  const today = formatIsoDate(now);
  const range = { from: from ?? to ?? today, to: to ?? today };
  const isReal = [range.from, range.to].every((date) => !Number.isNaN(startOfDate(date).getTime()) && formatIsoDate(startOfDate(date)) === date);
  const isShort = isReal && startOfDate(range.to) < addHours(startOfDate(range.from), MAX_DAYS * 24);
  if (isShort && range.from <= range.to && range.to <= today) return range;
  throw new BusinessError("BAD_RANGE", `Tanggalnya harus berurutan, paling lama ${MAX_DAYS} hari, dan paling akhir hari ini, ${today}.`);
}

export const describeRange = ({ from, to }: DayRange) => [...new Set([from, to])].map((date) => formatDate(startOfDate(date))).join(" sampai ");

// Pesanan yang uangnya masuk dalam rentang itu. Omzetnya dihitung sama dengan di Beranda (readToday): menurut kapan
// dibayar, termasuk ongkir, dan dikurangi yang sudah dikembalikan.
export async function readSales(tx: Tx, range: DayRange) {
  const isWithin = and(gte(payments.paidAt, startOfDate(range.from)), lt(payments.paidAt, addHours(startOfDate(range.to), 24)));
  const paid = await tx
    .select({
      id: orders.id,
      code: orders.code,
      status: orders.status,
      customerName: customers.displayName,
      paidAt: payments.paidAt,
      subtotalIdr: orders.subtotalIdr,
      discountIdr: orders.discountIdr,
      shippingCostIdr: orders.shippingCostIdr,
      paidIdr: payments.amountIdr,
      refundedIdr: returnedIdr.mapWith(Number),
      refundedItems: refunds.items,
    })
    .from(payments)
    .innerJoin(orders, and(eq(orders.tenantId, payments.tenantId), eq(orders.id, payments.orderId)))
    .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
    .leftJoin(refunds, and(eq(refunds.tenantId, payments.tenantId), eq(refunds.paymentId, payments.id)))
    .where(and(eq(payments.status, "paid"), isWithin))
    .orderBy(asc(payments.paidAt), asc(orders.code));
  const items = await tx.select().from(orderItems).where(inArray(orderItems.orderId, paid.map(({ id }) => id))).orderBy(asc(orderItems.name));

  const rows = paid.map((order) => ({
    ...order,
    goods: items.filter(({ orderId }) => orderId === order.id).map(({ qty, name }) => `${qty} ${name}`).join(", "),
    incomeIdr: order.paidIdr - order.refundedIdr,
  }));
  const kept = rows.filter(({ status }) => status !== "cancelled" && status !== "refunded");
  const sold = kept.flatMap(({ id, refundedItems }) => withoutRefunded(items.filter(({ orderId }) => orderId === id), refundedItems ?? []));
  return { range, rows, total: totalOf(rows), bestSellers: rankGoods(sold) };
}

const AMOUNTS = ["subtotalIdr", "discountIdr", "shippingCostIdr", "paidIdr", "refundedIdr", "incomeIdr"] as const;
type Amounts = Record<(typeof AMOUNTS)[number], number>;

const totalOf = (rows: Amounts[]) => Object.fromEntries(AMOUNTS.map((field) => [field, rows.reduce((sum, row) => sum + row[field], 0)])) as Amounts;

function rankGoods(items: { name: string; qty: number }[]) {
  const sold = new Map<string, number>();
  for (const { name, qty } of items) sold.set(name, (sold.get(name) ?? 0) + qty);
  return [...sold].map(([name, qty]) => ({ name, qty })).sort((one, other) => other.qty - one.qty || one.name.localeCompare(other.name)).slice(0, BEST_SELLERS);
}

const HEADER = ["Pesanan", "Pelanggan", "Dibayar (WIB)", "Barang", "Subtotal", "Diskon", "Ongkir", "Total dibayar", "Dikembalikan", "Omzet"];

// Nominalnya ditulis sebagai angka polos, supaya bisa dijumlahkan di lembar kerja.
export function salesToCsv({ rows, total }: Pick<Sales, "rows" | "total">): string {
  const amounts = (row: Amounts) => AMOUNTS.map((field) => row[field]);
  return toCsv([
    HEADER,
    ...rows.map((row) => [row.code, row.customerName, row.paidAt ? formatSheetTime(row.paidAt) : "", row.goods, ...amounts(row)]),
    ["Jumlah", `${rows.length} pesanan`, "", "", ...amounts(total)],
  ]);
}
