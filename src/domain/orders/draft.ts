import { and, eq, inArray, sql } from "drizzle-orm";
import { orderItems, orders, tenants, type Address, type OrderShipping } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import { calculateTotals, formatRupiah } from "../../lib/money.ts";
import { addHours } from "../../lib/time.ts";
import { recordAudit } from "../audit/record.ts";
import { attachProducts, lockProducts } from "../catalog/find.ts";
import { changeReservation, requireStock, totalPerProduct } from "../catalog/stock.ts";
import { measureParcel, requireDeliverable, requireQuote, type Line } from "../shipping/quotes.ts";
import { cancelOrder } from "./cancel.ts";
import { findDiscountRulings } from "./discount.ts";

// Menurut Batas Kuasa sekarang: diskon yang boleh diberikan agen tanpa bertanya, dan yang tidak boleh dilewati siapa pun.
export type DiscountLimits = { automaticPct: number; highestPct: number };

export type DraftRequest = {
  tenantId: string;
  conversationId: string;
  customerId: string;
  now: Date;
  items: { sku: string; qty: number; note?: string }[];
  destination?: Address & { recipient: string };
  shippingQuoteId?: string;
  discountLimits: DiscountLimits;
};

// Satu pelanggan punya paling banyak satu pesanan yang belum dibayar. Draf ditulis ulang seluruhnya dari
// permintaan ini; tagihan yang belum dibayar dibatalkan dulu lalu diganti draf baru.
// Harga dari katalog dan ongkir dari kutipan; permintaan tidak pernah membawa angka uang (INV-01).
export async function upsertDraftOrder(tx: Tx, request: DraftRequest) {
  const { tenantId, conversationId, customerId, now } = request;
  await tx.select({ id: orders.id }).from(orders).where(isOpenFor(customerId)).for("no key update");
  const { open, items, missing, droppedDiscount, price } = await priceDraft(tx, request);
  const values = { ...price, expiresAt: addHours(now, env().DRAFT_TTL_HOURS) };

  // Semua barang yang terlibat dikunci sekaligus, karena penggantian tagihan menyentuh isi lama dan isi baru.
  await lockProducts(tx, [...(open?.items ?? []), ...items].map((item) => item.productId));
  const draft = open?.status === "draft" ? open : null;
  const replaced = open?.status === "awaiting_payment" ? open : null;
  if (replaced) await cancelOrder(tx, { tenantId, orderId: replaced.id, actor: "agent", why: "diganti pesanan baru" });

  const [order] = draft
    ? await tx.update(orders).set(values).where(eq(orders.id, draft.id)).returning()
    : await tx
        .insert(orders)
        .values({ tenantId, code: await nextOrderCode(tx), customerId, conversationId, ...values })
        .returning();
  if (!order) throw new Error("Draf pesanan tidak tersimpan.");

  await changeReservation(tx, { tenantId, orderId: order.id, actor: "agent" }, draft?.items ?? [], items);
  await tx.delete(orderItems).where(eq(orderItems.orderId, order.id));
  await tx.insert(orderItems).values(items.map((item) => ({ tenantId, orderId: order.id, ...item })));
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    action: "order.draft_saved",
    entityType: "order",
    entityId: order.id,
    summary: `Draf ${order.code} disimpan, total ${formatRupiah(order.totalIdr)}`,
  });
  return { ...order, items, missing, droppedDiscount, replacedCode: replaced?.code ?? null };
}

// Isi dan harga draf bila permintaan ini disimpan. Tidak mengubah apa pun, jadi dipakai juga untuk Kartu Restu.
export async function priceDraft(tx: Tx, request: DraftRequest) {
  const open = await findOpenOrder(tx, request.customerId);
  const lines = await attachProducts(tx, request.items);
  const { missing, ...delivery } = await resolveShipping(tx, lines, request);
  const items = lines.map(({ product, qty, note }) => ({
    productId: product.id,
    sku: product.sku,
    name: product.name,
    qty,
    unitPriceIdr: product.priceIdr,
    note: note ?? null,
  }));
  requireStock(lines.map(({ product }) => product), open?.items ?? [], items);
  const dropped = open && (await whyDropped(tx, open, items, request.discountLimits));
  const discountPct = dropped ? 0 : (open?.discountPct ?? 0);
  const price = { ...delivery, discountPct, ...calculateTotals({ items, discountPct, shippingCostIdr: delivery.shippingCostIdr }) };
  return { open, items, missing, droppedDiscount: dropped ? { percent: open.discountPct, why: dropped } : null, price };
}

// Diskon lama hanya ikut selama barangnya sama dan masih boleh diberikan sekarang tanpa bertanya lagi: di dalam batas
// otomatis, atau sudah pernah disetujui pemilik untuk barang yang sama. Alamatnya boleh berubah. null: ikut, atau memang tidak ada.
async function whyDropped(tx: Tx, open: OpenOrder, items: Goods[], { automaticPct, highestPct }: DiscountLimits): Promise<string | null> {
  if (open.discountPct === 0) return null;
  if (!isSameGoods(open.items, items)) return "barangnya berubah";
  const { approvedPct } = await findDiscountRulings(tx, open);
  const allowedPct = Math.min(highestPct, Math.max(automaticPct, approvedPct ?? 0));
  return open.discountPct > allowedPct ? "Batas Kuasa pemilik sudah berubah" : null;
}

type Goods = { productId: string; qty: number };

function isSameGoods(before: Goods[], after: Goods[]): boolean {
  const [old, wanted] = [totalPerProduct(before), totalPerProduct(after)];
  return old.size === wanted.size && [...old].every(([productId, qty]) => wanted.get(productId) === qty);
}

async function resolveShipping(tx: Tx, lines: Line[], { destination, shippingQuoteId, now }: DraftRequest) {
  const incomplete = { shipping: null, shippingCostIdr: 0 };
  if (!destination) return { ...incomplete, missing: ["alamat tujuan", "ongkir"] };

  const { recipient, ...address } = destination;
  requireDeliverable(lines, address.postalCode);
  if (!shippingQuoteId) return { ...incomplete, missing: ["ongkir"] };

  const parcel = { destPostal: address.postalCode, weightGram: measureParcel(lines).weightGram };
  const quote = await requireQuote(tx, shippingQuoteId, parcel, now);
  requireDeliverable(lines, address.postalCode, quote.service);
  const shipping: OrderShipping = { recipient, address, courier: quote.courier, service: quote.service, quoteId: quote.id };
  return { shipping, shippingCostIdr: quote.costIdr, missing: [] };
}

const isOpenFor = (customerId: string) => and(eq(orders.customerId, customerId), inArray(orders.status, ["draft", "awaiting_payment"]));

type OpenOrder = NonNullable<Awaited<ReturnType<typeof findOpenOrder>>>;

async function findOpenOrder(tx: Tx, customerId: string) {
  const [order] = await tx.select().from(orders).where(isOpenFor(customerId));
  if (!order) return null;

  const items = await tx
    .select({ productId: orderItems.productId, qty: orderItems.qty })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));
  return { ...order, items };
}

async function nextOrderCode(tx: Tx): Promise<string> {
  const [store] = await tx
    .update(tenants)
    .set({ lastOrderNumber: sql`${tenants.lastOrderNumber} + 1` })
    .returning({ prefix: tenants.orderPrefix, number: tenants.lastOrderNumber });
  if (!store) throw new Error("Toko tidak ditemukan.");
  return `${store.prefix}-${store.number}`;
}
