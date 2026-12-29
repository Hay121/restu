import { and, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { customers, orders, products, shipments, shippingQuotes, tenants, type RefundItem, type TrackingEntry } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { courierName } from "../../lib/courier.ts";
import { formatRupiah } from "../../lib/money.ts";
import type { AuditAction } from "../audit/actions.ts";
import { recordAudit } from "../audit/record.ts";
import { BusinessError } from "../errors.ts";
import { isWithin, readOrder, type OrderReach } from "../orders/find.ts";
import { moveOrder, reopenOrder } from "../orders/status.ts";
import { findLatestPayment } from "../payments/bill.ts";

type Order = typeof orders.$inferSelect;
export type Shipment = typeof shipments.$inferSelect;
type Status = Shipment["status"];

// Satu pesanan punya paling banyak satu kiriman yang tidak dibatalkan (shipments_one_active).
export async function findActiveShipment(tx: Tx, orderId: string): Promise<Shipment | null> {
  const [shipment] = await tx.select().from(shipments).where(and(eq(shipments.orderId, orderId), ne(shipments.status, "cancelled")));
  return shipment ?? null;
}

// Yang ditempelkan sistem di pesan untuk pelanggan. Nomor resi tidak pernah ditulis model.
export const trackingLine = ({ waybill, ...courier }: Pick<Shipment, "courier" | "service" | "waybill">) =>
  `Dikirim dengan kurir ${courierName(courier)}. ${waybill ? `Nomor resi: ${waybill}` : "Nomor resinya menyusul."}`;

export async function requireShipment(tx: Tx, order: Pick<Order, "id" | "code" | "customerId">, reach: OrderReach): Promise<Shipment> {
  const shipment = await findActiveShipment(tx, order.id);
  if (shipment) return shipment;
  // Pelanggan jarang menyebut kodenya, dan model kadang memilih pesanan yang terbaru, bukan yang sudah dikirim.
  const onTheWay = await listParcelsOnTheWay(tx, order.customerId, reach);
  const hint = onTheWay.length > 0 ? ` Pesanan lain pelanggan ini yang sedang dikirim: ${onTheWay.join(", ")}.` : "";
  throw new BusinessError("NOT_SHIPPED", `Kurir untuk ${order.code} belum dipesan, jadi belum ada nomor resinya.${hint}`);
}

async function listParcelsOnTheWay(tx: Tx, customerId: string, reach: OrderReach): Promise<string[]> {
  const isTheirs = and(eq(orders.customerId, customerId), isWithin(reach), inArray(shipments.status, ["booked", "in_transit"]));
  const rows = await tx.select({ code: orders.code }).from(orders).innerJoin(shipments, eq(shipments.orderId, orders.id)).where(isTheirs).orderBy(desc(orders.createdAt));
  return rows.map(({ code }) => code);
}

export type ShipmentPlan = Exclude<Awaited<ReturnType<typeof planShipment>>, { problem: unknown }>;

// Semua yang dibutuhkan untuk memesan kurir satu pesanan, atau alasan mengapa kurirnya tidak boleh dipesan.
export async function planShipment(tx: Tx, { id, code }: Pick<Order, "id" | "code">, now: Date) {
  const order = await readOrder(tx, id);
  const payment = await findLatestPayment(tx, id);
  const booked = await tx.select().from(shipments).where(eq(shipments.orderId, id));
  const { shipping } = order;
  const refuse = (ruleId: "INV-04" | "MND-SHIP", reason: string) => ({ problem: { ruleId, reason } });
  if (payment?.status !== "paid") return refuse("INV-04", `Pesanan ${code} belum lunas, jadi kurirnya belum boleh dipesan.`);
  if (booked.some(({ status }) => status !== "cancelled")) return refuse("MND-SHIP", `Kurir untuk ${code} sudah dipesan. Tinggal kabari pelanggan, dengan tracking_for diisi ${code}.`);
  if (order.status !== "paid") return refuse("MND-SHIP", `Pesanan ${code} sudah dibatalkan atau dananya sudah dikembalikan, jadi tidak dikirim.`);
  if (!shipping) return refuse("MND-SHIP", `Alamat kirim ${code} belum ada. Tanyakan ke pemilik dengan ask_owner.`);

  const [store] = await tx.select().from(tenants);
  const [customer] = await tx.select().from(customers).where(eq(customers.id, order.customerId));
  if (!store || !customer) throw new Error("Data pengiriman tidak lengkap.");
  const catalog = await tx.select({ id: products.id, weightGram: products.weightGram }).from(products);
  const goods = withoutRefunded(order.items, order.refund?.items ?? []).map(({ productId, name, note, qty, unitPriceIdr }) => ({
    name,
    note,
    qty,
    valueIdr: unitPriceIdr,
    weightGram: catalog.find((product) => product.id === productId)?.weightGram ?? 0,
  }));
  const { street, city, postalCode } = shipping.address;
  const parcel = {
    originPostal: store.originPostalCode,
    destPostal: postalCode,
    weightGram: goods.reduce((total, { qty, weightGram }) => total + qty * weightGram, 0),
    valueIdr: goods.reduce((total, { qty, valueIdr }) => total + qty * valueIdr, 0),
  };
  return {
    order: { ...order, shipping },
    paymentId: payment.id,
    paidAt: payment.paidAt,
    goods,
    parcel,
    from: { name: store.name, phone: store.phone, address: store.originAddress, postalCode: store.originPostalCode },
    to: { name: shipping.recipient ?? customer.displayName, phone: customer.phone, address: `${street}, ${city}`, postalCode },
    cancelledTimes: booked.length,
    hasLeftStore: booked.some(hasLeftStore),
    isStoppedByStore: (await findCancelledShipment(tx, id))?.isByStore === true,
    quotedIdr: shipping.quoteId ? await findQuotedCost(tx, shipping.quoteId, parcel, now) : null,
  };
}

const hasLeftStore = ({ tracking }: Pick<Shipment, "tracking">) => tracking.some(({ status }) => status === "in_transit");

const STOPPED_BY_STORE = "Dibatalkan toko";

// Kiriman yang terakhir batal, untuk diceritakan ke agen. note: keterangan dari kurirnya, kecuali toko sendiri yang membatalkannya.
export async function findCancelledShipment(tx: Tx, orderId: string) {
  const isOver = and(eq(shipments.orderId, orderId), eq(shipments.status, "cancelled"));
  const [last] = await tx.select().from(shipments).where(isOver).orderBy(desc(shipments.createdAt)).limit(1);
  if (!last) return null;
  const note = last.tracking.at(-1)?.note ?? "";
  return { note, hasLeftStore: hasLeftStore(last), isByStore: note === STOPPED_BY_STORE };
}

// Paket yang sempat dibawa kurir lalu batal belum tentu kembali utuh, jadi barangnya tidak dianggap ada di toko.
export async function isInStore(tx: Tx, { id, status }: Pick<Order, "id" | "status">): Promise<boolean> {
  return status === "processing" || (status === "paid" && !(await findCancelledShipment(tx, id))?.hasLeftStore);
}

// Barang yang dananya sudah dikembalikan tidak ikut dikemas.
export function withoutRefunded<Line extends { sku: string; qty: number }>(lines: Line[], refunded: RefundItem[]): Line[] {
  const left = new Map(refunded.map(({ sku, qty }) => [sku, qty]));
  return lines.flatMap((line) => {
    const taken = Math.min(line.qty, left.get(line.sku) ?? 0);
    left.set(line.sku, (left.get(line.sku) ?? 0) - taken);
    return line.qty > taken ? [{ ...line, qty: line.qty - taken }] : [];
  });
}

// Ongkir yang masih dijamin penyedianya untuk paket yang persis sama. null berarti harganya harus ditanyakan lagi.
async function findQuotedCost(tx: Tx, quoteId: string, { destPostal, weightGram }: { destPostal: string; weightGram: number }, now: Date) {
  const isSameParcel = and(eq(shippingQuotes.destPostal, destPostal), eq(shippingQuotes.weightGram, weightGram));
  const [quote] = await tx.select().from(shippingQuotes).where(and(eq(shippingQuotes.id, quoteId), gt(shippingQuotes.expiresAt, now), isSameParcel));
  return quote?.costIdr ?? null;
}

type Booking = Pick<typeof shipments.$inferInsert, "provider" | "providerRef" | "courier" | "service" | "waybill" | "costIdr">;

// Kurirnya sudah telanjur dipesan, jadi selalu dicatat. false berarti pesanannya berubah selagi kurirnya dipesan, misalnya
// dananya baru saja dikembalikan.
export async function recordShipment(tx: Tx, { tenantId, order, booking }: { tenantId: string; order: Pick<Order, "id" | "code">; booking: Booking }): Promise<boolean> {
  const isExpected = (await moveOrder(tx, order.id, "processing")) !== null;
  await tx.insert(shipments).values({ tenantId, orderId: order.id, ...booking });
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    action: "order.courier_booked",
    entityType: "order",
    entityId: order.id,
    summary: `Kurir ${courierName(booking)} dipesan untuk ${order.code}, ongkir ${formatRupiah(booking.costIdr)}`,
  });
  return isExpected;
}

export const markAnnounced = (tx: Tx, shipmentId: string) => tx.update(shipments).set({ announcedAt: sql`now()` }).where(eq(shipments.id, shipmentId));

const STEPS: Status[] = ["booked", "in_transit", "delivered"];
const EVENT: Record<Exclude<Status, "booked">, { action: AuditAction; text: string }> = {
  in_transit: { action: "order.shipped", text: "dibawa kurir" },
  delivered: { action: "order.delivered", text: "sampai di tujuan" },
  cancelled: { action: "order.courier_cancelled", text: "dibatalkan kurir" },
};

type News = { status: Status; waybill: string | null; note: string };

// Menyimpan keadaan terbaru menurut kurirnya, dan memajukan pesanannya. null berarti tidak ada yang baru untuk pelanggan: kabar
// yang terlambat tidak memundurkan kiriman yang sudah lebih jauh.
export async function moveShipment(tx: Tx, { tenantId, shipment: { id, orderId }, news, now }: { tenantId: string; shipment: Pick<Shipment, "id" | "orderId">; news: News; now: Date }) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("no key update");
  const [before] = await tx.select().from(shipments).where(eq(shipments.id, id)); // Dibaca sesudah pesanannya dikunci.
  if (!order || !before) throw new Error("Kiriman tidak ditemukan.");
  const isCancelled = news.status === "cancelled";
  if (before.status === "cancelled" || (isCancelled && before.status === "delivered")) return null;
  const hasMoved = isCancelled || STEPS.indexOf(news.status) > STEPS.indexOf(before.status);
  const hasNewWaybill = news.waybill !== null && news.waybill !== before.waybill;
  // Satu status toko bisa berarti beberapa keadaan di kurirnya, misalnya paket yang ditahan. Keterangannya untuk pemilik.
  const hasNewNote = news.status === before.status && news.note !== before.tracking.at(-1)?.note;
  if (!hasMoved && !hasNewWaybill && !hasNewNote) return null;

  const entry: TrackingEntry = { status: news.status, note: news.note, at: now.toISOString() };
  const tracking = hasMoved || hasNewNote ? [...before.tracking, entry] : before.tracking;
  const change = { waybill: news.waybill ?? before.waybill, status: hasMoved ? news.status : before.status, tracking };
  const [shipment = before] = await tx.update(shipments).set(change).where(eq(shipments.id, id)).returning();
  if (hasNewNote) {
    await recordAudit(tx, { tenantId, actorType: "system", action: "order.courier_note", entityType: "order", entityId: orderId, summary: `Kabar kurir ${order.code}: ${news.note}` });
  }
  if (hasMoved && shipment.status !== "booked") {
    if (shipment.status === "cancelled") await reopenOrder(tx, orderId);
    else await moveOrder(tx, orderId, shipment.status === "delivered" ? "delivered" : "shipped");
    const { action, text } = EVENT[shipment.status];
    await recordAudit(tx, { tenantId, actorType: "system", action, entityType: "order", entityId: orderId, summary: `Kiriman ${order.code} ${text}` });
  }
  return hasMoved || hasNewWaybill ? { order, shipment, hasMoved, hasNewWaybill } : null;
}

// Toko sendiri yang membatalkan kurirnya, sesudah penyedianya setuju. Pesanannya kembali menunggu diurus.
export async function dropShipment(tx: Tx, { tenantId, order, shipment, now }: { tenantId: string; order: Pick<Order, "id" | "code">; shipment: Shipment; now: Date }) {
  await reopenOrder(tx, order.id);
  const entry: TrackingEntry = { status: "cancelled", note: STOPPED_BY_STORE, at: now.toISOString() };
  await tx.update(shipments).set({ status: "cancelled", tracking: [...shipment.tracking, entry] }).where(eq(shipments.id, shipment.id));
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    action: "order.courier_dropped",
    entityType: "order",
    entityId: order.id,
    summary: `Pemesanan kurir untuk ${order.code} dibatalkan`,
  });
}
