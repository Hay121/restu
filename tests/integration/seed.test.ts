import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  customers,
  mandates,
  mandateVersions,
  orderItems,
  orders,
  payments,
  products,
  shipments,
  stockMovements,
  tenants,
} from "@/db/schema";
import { seedDemoStore } from "@/db/seed";
import { withTenant } from "@/db/tenant";
import { calculateTotals } from "@/lib/money";
import { addHours, hoursSince } from "@/lib/time";
import { cleanUp } from "./helpers";

const id = randomUUID();
const now = new Date();
let data: Awaited<ReturnType<typeof readAll>>;

const readAll = () =>
  withTenant(id, async (tx) => ({
    tenant: (await tx.select().from(tenants))[0],
    mandate: (await tx.select().from(mandates))[0],
    mandateVersions: await tx.select().from(mandateVersions),
    products: await tx.select().from(products),
    movements: await tx.select().from(stockMovements),
    customers: await tx.select().from(customers),
    orders: await tx.select().from(orders).orderBy(orders.createdAt),
    items: await tx.select().from(orderItems),
    payments: await tx.select().from(payments),
    shipments: await tx.select().from(shipments),
  }));

beforeAll(async () => {
  await withTenant(id, (tx) =>
    seedDemoStore(tx, { tenantId: id, now, expiresAt: addHours(now, 24), invoiceTtlHours: 96 }),
  );
  data = await readAll();
});
afterAll(() => cleanUp({ id }));

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const customerNamed = (name: string) => data.customers.find((customer) => customer.displayName === name);
const ordersOf = (name: string) => data.orders.filter((order) => order.customerId === customerNamed(name)?.id);

describe("isi toko demo", () => {
  it("sesuai PRD §8: satu toko, 12 produk, 8 pelanggan, 15 pesanan", () => {
    expect(data.tenant).toMatchObject({ name: "Kopi Tepi Hujan", kind: "sandbox", ownerName: "Rina", originPostalCode: "16122" });
    expect(data.products).toHaveLength(12);
    expect(data.customers).toHaveLength(8);
    expect(data.orders).toHaveLength(15);
  });

  it("jumlah pesanan tiap pelanggan sesuai riwayat di PRD", () => {
    const counts = Object.fromEntries(data.customers.map((customer) => [customer.displayName, ordersOf(customer.displayName).length]));
    expect(counts).toEqual({
      "Sari Wulandari": 1,
      "Dimas Aryo": 4,
      "Yoga Pratama": 0,
      "Mbak Intan": 6,
      "Bu Ratna": 2,
      "Fajar Nugroho": 1,
      "Lia Kusuma": 1,
      "Pembeli Iseng": 0,
    });
  });

  it("status pesanannya beragam", () => {
    const counts = Object.groupBy(data.orders, (order) => order.status);
    expect(Object.fromEntries(Object.entries(counts).map(([status, list]) => [status, list.length]))).toEqual({
      delivered: 9,
      shipped: 2,
      paid: 1,
      awaiting_payment: 3,
    });
  });

  it("hanya memakai nomor telepon palsu dan alamat contoh", () => {
    for (const customer of data.customers) {
      expect(customer.phone).toMatch(/^0812-0000-01\d\d$/);
      if (customer.address) expect(customer.address.street).toMatch(/^Jl\. Contoh No\. \d+$/);
    }
  });

  it("mandatnya versi 1 dan tercatat di riwayat", () => {
    expect(data.mandate).toMatchObject({ version: 1, settings: { autonomy_level: "mandat", discount: { auto_max_pct: 10, hard_max_pct: 30 } } });
    expect(data.mandateVersions).toHaveLength(1);
    expect(data.mandateVersions[0]?.settings).toEqual(data.mandate?.settings);
  });
});

describe("tagihan yang belum dibayar", () => {
  it.each([
    ["Fajar Nugroho", 26],
    ["Bu Ratna", 30],
    ["Lia Kusuma", 49],
  ])("milik %s berumur %i jam dan belum kedaluwarsa selama sandbox hidup", (name, age) => {
    const order = ordersOf(name).find((candidate) => candidate.status === "awaiting_payment");
    expect(order && hoursSince(order.createdAt, now)).toBe(age);
    expect(order?.expiresAt && order.expiresAt > addHours(now, 24)).toBe(true);
  });

  it("milik Lia ternyata sudah lunas menurut penyedia", () => {
    const [order] = ordersOf("Lia Kusuma");
    const payment = data.payments.find((candidate) => candidate.orderId === order?.id);
    expect(payment).toMatchObject({ status: "pending", raw: { mock_status: "paid" } });
  });
});

describe("angka yang saling cocok", () => {
  it("total setiap pesanan sama dengan hitungan dari barangnya", () => {
    for (const order of data.orders) {
      const items = data.items.filter((item) => item.orderId === order.id);
      expect(items.length, order.code).toBeGreaterThan(0);
      expect(order, order.code).toMatchObject(calculateTotals({ items, ...order }));
    }
  });

  it("harga di pesanan sama dengan katalog", () => {
    for (const item of data.items) {
      const product = data.products.find((candidate) => candidate.id === item.productId);
      expect(item).toMatchObject({ sku: product?.sku, name: product?.name, unitPriceIdr: product?.priceIdr });
    }
  });

  it("setiap pesanan punya satu tagihan senilai totalnya, lunas kecuali yang menunggu", () => {
    for (const order of data.orders) {
      const own = data.payments.filter((payment) => payment.orderId === order.id);
      expect(own, order.code).toHaveLength(1);
      expect(own[0]).toMatchObject({
        provider: "mock",
        amountIdr: order.totalIdr,
        status: order.status === "awaiting_payment" ? "pending" : "paid",
      });
    }
  });

  it("hanya pesanan yang sudah dikirim yang punya resi", () => {
    const shipped = data.orders.filter((order) => ["shipped", "delivered"].includes(order.status)).map((order) => order.id);
    expect(data.shipments.map((shipment) => shipment.orderId).toSorted()).toEqual(shipped.toSorted());
    expect(data.shipments.every((shipment) => shipment.provider === "mock" && shipment.waybill?.startsWith("SIM-"))).toBe(true);
  });

  it("cold brew hanya dikirim kurir instan ke kode pos berawalan 16", () => {
    for (const item of data.items.filter((candidate) => candidate.sku === "KTH-CBR-1L")) {
      const order = data.orders.find((candidate) => candidate.id === item.orderId);
      expect(order?.shipping?.service).toBe("instan");
      expect(order?.shipping?.address.postalCode).toMatch(/^16/);
    }
  });

  it("stok dan reservasi sama dengan jumlah catatan perubahannya", () => {
    for (const product of data.products) {
      const own = data.movements.filter((movement) => movement.productId === product.id);
      const total = (reasons: string[]) => sum(own.filter((movement) => reasons.includes(movement.reason)).map((movement) => movement.delta));
      expect(total(["adjust", "sale", "refund"]), product.sku).toBe(product.stock);
      expect(total(["reserve", "release"]), product.sku).toBe(product.reserved);
    }
  });

  it("ringkasan pelanggan sama dengan pesanannya", () => {
    for (const customer of data.customers) {
      const own = ordersOf(customer.displayName);
      const paid = own.filter((order) => order.status !== "awaiting_payment");
      expect(customer).toMatchObject({ orderCount: own.length, totalSpentIdr: sum(paid.map((order) => order.totalIdr)) });
    }
  });
});
