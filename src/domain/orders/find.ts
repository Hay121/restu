import { and, asc, desc, eq, inArray, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { approvals, orderItems, orders, payments, refunds, shipments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { BusinessError } from "../errors.ts";

const RECENT_ORDERS = 5;

// Pesanan mana saja yang boleh dilihat sebuah run: satu pesanan, milik satu pelanggan, atau semuanya untuk misi pemilik.
export type OrderReach = { orderId: string } | { customerId: string } | "whole_store";

export function isWithin(reach: OrderReach): SQL | undefined {
  if (reach === "whole_store") return undefined; // Toko lain tetap tertutup oleh RLS.
  return "orderId" in reach ? eq(orders.id, reach.orderId) : eq(orders.customerId, reach.customerId);
}

// INV-06: pesanan di luar jangkauannya diperlakukan sama dengan pesanan yang tidak ada.
export async function findOrder(tx: Tx, code: string, reach: OrderReach) {
  const [order] = await tx.select().from(orders).where(and(eq(orders.code, code), isWithin(reach)));
  if (!order) throw new BusinessError("UNKNOWN_ORDER", `Pesanan ${code} tidak ada ${reach === "whole_store" ? "di toko ini" : "pada pelanggan ini"}.`);
  return order;
}

export const listOrderItems = (tx: Tx, orderId: string) =>
  tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.name));

export const listRecentOrders = (tx: Tx, customerId: string) => listOrders(tx, eq(orders.customerId, customerId));

export const listActiveOrders = (tx: Tx, customerId: string) =>
  listOrders(tx, and(eq(orders.customerId, customerId), notInArray(orders.status, ["delivered", "cancelled", "refunded"])));

// Berapa kali pemilik sudah menolak permintaan yang sama untuk satu pesanan.
export const countRefusals = (tx: Tx, toolName: string, code: string) =>
  tx.$count(approvals, and(eq(approvals.toolName, toolName), eq(approvals.status, "rejected"), sql`${approvals.args} ->> 'order_code' = ${code}`));

export async function readOrder(tx: Tx, orderId: string) {
  const [order] = await listOrders(tx, eq(orders.id, orderId));
  if (!order) throw new Error("Pesanan tidak ditemukan.");
  return order;
}

async function listOrders(tx: Tx, condition: SQL | undefined) {
  const rows = await tx.select().from(orders).where(condition).orderBy(desc(orders.createdAt)).limit(RECENT_ORDERS);
  const ids = rows.map((order) => order.id);
  const items = await tx.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.name));
  const returned = await tx
    .select({ orderId: payments.orderId, amountIdr: refunds.amountIdr, items: refunds.items, status: refunds.status, isManual: sql<boolean>`${payments.approvalId} is not null` })
    .from(refunds)
    .innerJoin(payments, and(eq(payments.tenantId, refunds.tenantId), eq(payments.id, refunds.paymentId)))
    .where(inArray(payments.orderId, ids));
  const parcels = await tx
    .select()
    .from(shipments)
    .where(and(inArray(shipments.orderId, ids), ne(shipments.status, "cancelled")));
  return rows.map((order) => ({
    ...order,
    items: items.filter((item) => item.orderId === order.id),
    refund: returned.find(({ orderId }) => orderId === order.id) ?? null,
    shipment: parcels.find(({ orderId }) => orderId === order.id) ?? null,
  }));
}
