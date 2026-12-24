import { and, asc, count, eq, gt, max, ne, notInArray, sql } from "drizzle-orm";
import { approvals, orderItems, orders, products } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { applyDiscount, formatRupiah } from "../../lib/money.ts";
import { recordAudit } from "../audit/record.ts";
import { BusinessError } from "../errors.ts";

type Order = typeof orders.$inferSelect;

export function discountProblem({ code, status }: Pick<Order, "code" | "status">): string | null {
  if (status === "draft") return null;
  if (status === "awaiting_payment") return `${code} sudah ditagih. Simpan ulang drafnya, beri diskonnya, lalu tagih lagi.`;
  return `${code} bukan draf lagi, jadi harganya tidak bisa diubah.`;
}

// Yang perlu ditimbang pemilik: modal barangnya, sisa stoknya, dan diskon yang pernah diterima pelanggan ini.
export async function weighDiscount(tx: Tx, order: Pick<Order, "id" | "customerId">) {
  const lines = await tx
    .select({
      name: products.name,
      costIdr: sql<number>`${products.costIdr} * ${orderItems.qty}`.mapWith(Number),
      left: sql<number>`${products.stock} - ${products.reserved}`.mapWith(Number),
    })
    .from(orderItems)
    .innerJoin(products, and(eq(products.tenantId, orderItems.tenantId), eq(products.id, orderItems.productId)))
    .where(eq(orderItems.orderId, order.id))
    .orderBy(asc(products.name));
  const wasDiscounted = and(
    eq(orders.customerId, order.customerId),
    ne(orders.id, order.id),
    gt(orders.discountPct, 0),
    notInArray(orders.status, ["draft", "cancelled"]),
  );
  const [past] = await tx.select({ times: count(), highestPct: max(orders.discountPct) }).from(orders).where(wasDiscounted);
  return { lines, costIdr: lines.reduce((sum, line) => sum + line.costIdr, 0), past: past ?? { times: 0, highestPct: null } };
}

// Persen terkecil yang sudah ditolak pemilik untuk pesanan ini. Begitu isinya berubah, boleh ditanyakan lagi.
export async function findRefusedDiscount(tx: Tx, { code, subtotalIdr }: Pick<Order, "code" | "subtotalIdr">): Promise<number | null> {
  const isRefusal = and(eq(approvals.toolName, "apply_discount"), eq(approvals.status, "rejected"), sql`${approvals.args} ->> 'order_code' = ${code}`);
  const refusals = await tx.select({ card: approvals.card }).from(approvals).where(isRefusal);
  const percents = refusals.flatMap(({ card: { form } }) => (form?.field === "percent" && form.subtotalIdr === subtotalIdr ? [form.value] : []));
  return percents.length > 0 ? Math.min(...percents) : null;
}

// Diskonnya ditimpa, bukan ditambah, jadi panggilan yang terulang tidak memotong harga dua kali.
export async function setDiscount(tx: Tx, request: { tenantId: string; orderId: string; percent: number; approvalId: string | null }) {
  const { tenantId, orderId, percent, approvalId } = request;
  const isDraft = and(eq(orders.id, orderId), eq(orders.status, "draft"));
  const [draft] = await tx.select().from(orders).where(isDraft).for("no key update");
  if (!draft) throw new BusinessError("ORDER_CHANGED", "Pesanan ini baru saja ditagih atau dibatalkan, jadi diskonnya tidak diberikan.");

  const price = { discountPct: percent, ...applyDiscount({ ...draft, discountPct: percent }) };
  await tx.update(orders).set(price).where(eq(orders.id, orderId));
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    action: "order.discounted",
    entityType: "order",
    entityId: orderId,
    summary: `Diskon ${percent}% (${formatRupiah(price.discountIdr)}) untuk ${draft.code}`,
    data: { discount_idr: price.discountIdr, approval_id: approvalId },
  });
  return { ...draft, ...price };
}
