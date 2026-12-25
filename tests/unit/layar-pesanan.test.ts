import { describe, expect, it } from "vitest";
import type { OrderView } from "@/domain/orders/detail";
import { DeliveryNote, OrderNote } from "@/ui/console/order-note";
import { OrderRows } from "@/ui/console/order-rows";
import { OrderTimeline } from "@/ui/console/order-timeline";
import { markupOf, textOf } from "./stage-view";

const at = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB
const order: OrderView = {
  code: "KTH-1016",
  status: "awaiting_payment",
  createdAt: at,
  expiresAt: new Date("2026-12-26T07:02:00Z"),
  customer: { name: "Dimas Aryo", phone: "0812-0000-0001" },
  conversationId: "c1",
  items: [{ id: "i1", name: "Kopi Halimun 200 gr", qty: 5, unitPriceIdr: 85_000, note: "giling halus" }],
  subtotalIdr: 425_000,
  discountPct: 20,
  discountIdr: 85_000,
  shippingCostIdr: 10_000,
  totalIdr: 350_000,
  shipping: { recipient: "Dimas Aryo", address: { street: "Jl. Contoh No. 2", city: "Bogor", postalCode: "16122" }, courier: "simulasi", service: "reguler" },
  payment: { status: "pending", amountIdr: 350_000, paidAt: null, url: "/bayar/mock-1", isSimulated: true, isManual: false },
  refund: null,
  shipment: null,
  followUp: null,
  timeline: [],
};
const PAID = { status: "paid" as const, amountIdr: 350_000, paidAt: at, url: "/bayar/mock-1", isSimulated: false };
const note = (change: Partial<OrderView> = {}) => markupOf(OrderNote, { order: { ...order, ...change } });

describe("nota pesanan", () => {
  it("menghitung dari barang sampai totalnya", () => {
    expect(textOf(note())).toContain("5 Kopi Halimun 200 gr Rp425.000 @ Rp85.000, giling halus");
    expect(textOf(note())).toMatch(/Diskon 20% -Rp85\.000 .*Ongkir simulasi reguler Rp10\.000 .*Total Rp350\.000/);
    expect(textOf(note({ discountPct: 0, discountIdr: 0 }))).not.toContain("Diskon");
  });

  it("yang belum dibayar menyebut batas waktunya dan halaman bayarnya, dengan catatan simulasi", () => {
    const html = note();
    expect(textOf(html)).toContain("Belum dibayar, ditunggu sampai 26 Des 2026, 14.02 WIB.");
    expect(html).toContain('href="/bayar/mock-1"');
    expect(textOf(html)).toContain("Pembayaran memakai simulasi. Tidak ada uang yang berpindah.");
  });

  it("yang sudah dibayar menyebut kapan, dan dana yang kembali beserta barangnya", () => {
    const html = note({ status: "paid", payment: { ...PAID, isManual: false }, refund: { amountIdr: 65_000, goods: "1 Kopi Halimun 200 gr", reason: "Bungkusnya sobek", status: "succeeded", createdAt: at } });
    expect(textOf(html)).toMatch(/Dibayar Rp350\.000 25 Des 2026, 14\.02 WIB .*Dikembalikan -Rp65\.000 Barang: 1 Kopi Halimun 200 gr Alasan: Bungkusnya sobek Dananya sudah dikirim\./);
    expect(html).not.toContain("/bayar/mock-1");
    expect(textOf(html)).not.toContain("simulasi. Tidak ada uang");
  });

  it("dana untuk pembayaran manual dikirim pemilik sendiri, jadi tidak disebut sudah dikirim", () => {
    const refund = { amountIdr: 65_000, goods: "1 Kopi Halimun 200 gr", reason: "Bungkusnya sobek", status: "succeeded" as const, createdAt: at };
    expect(textOf(note({ status: "refunded", payment: { ...PAID, isManual: true }, refund }))).toContain("Dananya kamu kirim sendiri lewat transfer.");
  });

  it("pembayaran yang dicatat manual menyebut siapa yang memastikannya", () => {
    const paid = (isManual: boolean) => textOf(note({ status: "paid", payment: { ...PAID, isManual } }));
    expect(paid(true)).toContain("25 Des 2026, 14.02 WIB, dicatat manual atas konfirmasimu");
    expect(paid(false)).not.toContain("manual");
  });

  it("draf belum punya tagihan", () => {
    expect(textOf(note({ status: "draft", payment: null, shipping: null, expiresAt: null }))).toMatch(/Belum ditagih/);
  });
});

describe("pengiriman", () => {
  const delivery = (change: Partial<OrderView>) => textOf(markupOf(DeliveryNote, { order: { ...order, ...change } }));
  it("menyebut alamat, lalu resi dan keadaannya begitu dikirim", () => {
    expect(delivery({})).toMatch(/Dimas Aryo .*Jl\. Contoh No\. 2, Bogor 16122 .*Belum dikirim/);
    const shipment = { courier: "simulasi", service: "reguler", waybill: "SIM-123", status: "in_transit" as const, note: null, isSimulated: true };
    expect(delivery({ status: "shipped", shipment })).toMatch(/Dalam perjalanan Kurir simulasi reguler, resi SIM-123 Pengiriman memakai simulasi\. Tidak ada kurir yang dipesan\./);
    expect(delivery({ status: "paid", shipment: { ...shipment, status: "cancelled", note: "Tidak ada kurir yang bisa menjemput", waybill: null } })).toMatch(/Tidak ada kurir yang bisa menjemput Kurir simulasi reguler, resi menyusul/);
    expect(delivery({ shipping: null })).toContain("Alamatnya belum ada.");
  });

  it.each(["cancelled", "refunded"] as const)("pesanan yang %s tidak menjanjikan pengiriman", (status) => {
    expect(delivery({ status })).toMatch(/Bogor 16122 .*Pesanan ini tidak dikirim\./);
    expect(delivery({ status })).not.toContain("Belum dikirim");
    expect(delivery({ status, shipping: null })).toBe(" Pesanan ini tidak dikirim. ");
    const shipment = { courier: "simulasi", service: "reguler", waybill: "SIM-123", status: "delivered" as const, note: null, isSimulated: true };
    expect(delivery({ status, shipment })).toMatch(/Sudah sampai Kurir simulasi reguler, resi SIM-123/);
  });
});

describe("garis waktu", () => {
  const event = { id: "1", at, text: "Draf KTH-1016 disimpan", actor: "agent" as const, isApproved: false, action: "order.draft_saved" };
  const timeline = (...events: OrderView["timeline"]) => textOf(markupOf(OrderTimeline, { events }));

  it.each<[string, Partial<typeof event> | { actor: "owner" | "customer" | "system" }, string]>([
    ["agen sendiri", {}, "Otomatis"],
    ["agen sesudah direstui", { isApproved: true, action: "order.discounted" }, "Direstui"],
    ["agen meminta restu", { action: "approval.requested" }, "Perlu restu"],
    ["pemilik", { actor: "owner" }, "Kamu"],
    ["sistem", { actor: "system" }, "Sistem"],
    ["pelanggan", { actor: "customer" }, "Pelanggan"],
  ])("menyebut pelakunya: %s", (_case, change, label) => {
    expect(timeline({ ...event, ...change })).toContain(`Draf KTH-1016 disimpan ${label}, 25 Des 2026, 14.02 WIB`);
  });

  it("yang pelakunya tidak tercatat dijelaskan, bukan dikarang", () => {
    expect(timeline({ ...event, text: "Pesanan dibuat", actor: null })).toMatch(/Pesanan dibuat 25 Des 2026, 14\.02 WIB .*pelakunya tidak tercatat/);
    expect(timeline(event)).not.toContain("tidak tercatat");
  });
});

it("baris daftar menuju rinciannya, dengan isi dan statusnya", () => {
  const html = markupOf(OrderRows, { orders: [{ code: "KTH-1016", status: "awaiting_payment", totalIdr: 350_000, createdAt: new Date("2026-12-23T07:02:00Z"), customerName: "Dimas Aryo", goods: "5 Kopi Halimun 200 gr" }], now: at });
  expect(html).toContain('href="/pesanan/KTH-1016"');
  for (const text of ["KTH-1016", "Dimas Aryo", "5 Kopi Halimun 200 gr", "Rp350.000", "Menunggu bayar", "48 jam lalu"]) expect(textOf(html)).toContain(text);
});
