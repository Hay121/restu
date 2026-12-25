import { randomInt, randomUUID } from "node:crypto";
import { calculateTotals } from "../../lib/money.ts";
import { addHours } from "../../lib/time.ts";
import type * as table from "../schema.ts";
import { CUSTOMERS, DEFAULT_MANDATE, ORDERS, PRODUCTS, STORE } from "./data.ts";

type OrderRow = typeof table.orders.$inferInsert;
type OrderItemRow = typeof table.orderItems.$inferInsert;
type PaymentRow = typeof table.payments.$inferInsert;
type ShipmentRow = typeof table.shipments.$inferInsert;
type MovementRow = typeof table.stockMovements.$inferInsert;
type TrackingEntry = table.TrackingEntry;

// expiresAt kosong berarti tokonya tidak dihapus sendiri. Hanya toko juri yang boleh begitu.
export type SeedOptions = { tenantId: string; now: Date; kind?: (typeof table.TENANT_KINDS)[number]; expiresAt: Date | null; invoiceTtlHours: number };

// Menyusun semua baris satu toko demo tanpa menyentuh basis data.
export function buildDemoStore({ tenantId, now, kind = "sandbox", expiresAt, invoiceTtlHours }: SeedOptions) {
  const products = new Map(
    PRODUCTS.map((product) => [product.sku, { ...product, tenantId, id: randomUUID(), reserved: 0 }]),
  );
  const customers = new Map(
    Object.entries(CUSTOMERS).map(([key, customer]) => [
      key,
      {
        ...customer,
        tenantId,
        id: randomUUID(),
        channel: "sim" as const,
        channelUserId: `sim-${key}`,
        orderCount: 0,
        totalSpentIdr: 0,
      },
    ]),
  );
  const orders: OrderRow[] = [];
  const orderItems: OrderItemRow[] = [];
  const payments: PaymentRow[] = [];
  const shipments: ShipmentRow[] = [];
  const movements: MovementRow[] = [];

  for (const [index, seed] of ORDERS.entries()) {
    const orderId = randomUUID();
    const createdAt = addHours(now, -seed.hoursAgo);
    const isPaid = seed.status !== "awaiting_payment";
    const customer = required(customers, seed.customer);
    const { discountPct = 0, shippingCostIdr } = seed;

    const items = Object.entries(seed.items).map(([sku, qty]) => ({ product: required(products, sku), qty }));
    const totals = calculateTotals({
      items: items.map(({ product, qty }) => ({ unitPriceIdr: product.priceIdr, qty })),
      discountPct,
      shippingCostIdr,
    });

    orders.push({
      tenantId,
      id: orderId,
      code: `${STORE.orderPrefix}-${STORE.firstOrderNumber + index}`,
      customerId: customer.id,
      status: seed.status,
      ...totals,
      discountPct,
      shippingCostIdr,
      shipping: customer.address && { address: customer.address, courier: "simulasi", service: seed.service },
      expiresAt: isPaid ? null : addHours(createdAt, invoiceTtlHours),
      createdAt,
    });

    for (const { product, qty } of items) {
      const { id: productId, sku, name, priceIdr: unitPriceIdr } = product;
      orderItems.push({ tenantId, orderId, productId, sku, name, qty, unitPriceIdr, createdAt });

      // Pesanan lunas mengurangi stok; yang menunggu pembayaran baru mereservasinya.
      const change = isPaid ? { delta: -qty, reason: "sale" as const } : { delta: qty, reason: "reserve" as const };
      movements.push({ tenantId, productId, ...change, refType: "order", refId: orderId, actor: "system", createdAt });
      if (!isPaid) product.reserved += qty;
    }

    const paymentRef = `mock-${randomUUID()}`;
    payments.push({
      tenantId,
      orderId,
      provider: "mock",
      providerRef: paymentRef,
      url: `/bayar/${paymentRef}`,
      amountIdr: totals.totalIdr,
      status: isPaid ? "paid" : "pending",
      paidAt: isPaid ? addHours(createdAt, 1) : null,
      raw: seed.providerSaysPaid ? { mock_status: "paid" } : {},
      createdAt,
    });

    if (seed.status === "shipped" || seed.status === "delivered") {
      const isDelivered = seed.status === "delivered";
      const pickedUp: TrackingEntry = { status: "in_transit", note: "Sedang diantar kurir", at: addHours(createdAt, 5).toISOString() };
      const received: TrackingEntry = { status: "delivered", note: "Sudah diterima", at: addHours(createdAt, 30).toISOString() };
      shipments.push({
        tenantId,
        orderId,
        provider: "mock",
        providerRef: `mock-${randomUUID()}`,
        courier: "simulasi",
        service: seed.service,
        waybill: `SIM-${randomInt(10_000_000, 100_000_000)}`,
        costIdr: shippingCostIdr,
        status: isDelivered ? "delivered" : "in_transit",
        tracking: isDelivered ? [pickedUp, received] : [pickedUp],
        raw: { mock_status: isDelivered ? "delivered" : "in_transit" },
        createdAt: addHours(createdAt, 2),
      });
    }

    customer.orderCount += 1;
    if (isPaid) customer.totalSpentIdr += totals.totalIdr;
  }

  // Stok awal = stok sekarang + yang sudah terjual, supaya catatan perubahannya genap.
  const openedAt = addHours(now, -90 * 24);
  for (const { id: productId, stock } of products.values()) {
    const sold = movements
      .filter((movement) => movement.productId === productId && movement.reason === "sale")
      .reduce((sum, movement) => sum - movement.delta, 0);
    movements.push({ tenantId, productId, delta: stock + sold, reason: "adjust", actor: "owner", createdAt: openedAt });
  }

  return {
    tenant: {
      id: tenantId,
      name: STORE.name,
      slug: `${STORE.slugPrefix}-${tenantId.slice(0, 8)}`,
      kind,
      ownerName: STORE.ownerName,
      originPostalCode: STORE.originPostalCode,
      originAddress: STORE.originAddress,
      phone: STORE.phone,
      orderPrefix: STORE.orderPrefix,
      lastOrderNumber: STORE.firstOrderNumber + ORDERS.length - 1,
      expiresAt,
      createdAt: now,
    },
    mandate: { tenantId, version: 1, settings: DEFAULT_MANDATE, updatedBy: "system" },
    products: [...products.values()],
    customers: [...customers.values()],
    orders,
    orderItems,
    payments,
    shipments,
    movements,
  };
}

function required<T>(map: Map<string, T>, key: string): T {
  const value = map.get(key);
  if (!value) throw new Error(`Data demo merujuk ${key}, yang tidak ada.`);
  return value;
}
