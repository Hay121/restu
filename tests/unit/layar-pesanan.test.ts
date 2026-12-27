import { describe, expect, it } from "vitest";
import { ORDER_STATUSES } from "@/db/schema";
import type { OrderView } from "@/domain/orders/detail";
import type { OrderRow } from "@/domain/orders/list";
import { DeliveryNote } from "@/ui/console/delivery-note";
import { countIn, FINISHED, groupOf, hrefOf, ORDER_GROUPS, PACKING, type OrderGroup } from "@/ui/console/order-groups";
import { OrderJourney } from "@/ui/console/order-journey";
import { OrderNote } from "@/ui/console/order-note";
import { OrderRows } from "@/ui/console/order-rows";
import { OrderSection } from "@/ui/console/order-section";
import { stepsOf } from "@/ui/console/order-steps";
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
const UNPAID = groupOf("awaiting_payment")!;
const note = (change: Partial<OrderView> = {}) => markupOf(OrderNote, { order: { ...order, ...change } });

describe("nota pesanan", () => {
  it("menghitung dari barang sampai totalnya", () => {
    expect(textOf(note())).toContain("5 Kopi Halimun 200 gr @ Rp85.000, giling halus Rp425.000");
    expect(textOf(note())).toMatch(/Diskon 20% -Rp85\.000 .*Ongkir reguler \(simulasi\) Rp10\.000 .*Total Rp350\.000/);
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
    expect(delivery({ status: "shipped", shipment })).toMatch(/Dalam perjalanan Kurir reguler \(simulasi\), resi SIM-123 Pengiriman memakai simulasi\. Tidak ada kurir yang datang\./);
    expect(delivery({ status: "paid", shipment: { ...shipment, status: "cancelled", note: "Tidak ada kurir yang bisa menjemput", waybill: null } })).toMatch(/Tidak ada kurir yang bisa menjemput Kurir reguler \(simulasi\), resi menyusul/);
    expect(delivery({ shipping: null })).toContain("Alamatnya belum ada.");
  });

  it("alamat dan resinya bisa disalin", () => {
    const shipment = { courier: "simulasi", service: "reguler", waybill: "SIM-123", status: "in_transit" as const, note: null, isSimulated: true };
    const html = markupOf(DeliveryNote, { order: { ...order, status: "shipped", shipment } });
    expect(html).toContain('aria-label="Salin alamat"');
    expect(html).toContain('aria-label="Salin nomor resi SIM-123"');
  });

  it.each(["cancelled", "refunded"] as const)("pesanan yang %s tidak menjanjikan pengiriman", (status) => {
    expect(delivery({ status })).toMatch(/Bogor 16122 .*Pesanan ini tidak dikirim\./);
    expect(delivery({ status })).not.toContain("Belum dikirim");
    expect(delivery({ status, shipping: null })).toBe(" Pesanan ini tidak dikirim. ");
    const shipment = { courier: "simulasi", service: "reguler", waybill: "SIM-123", status: "delivered" as const, note: null, isSimulated: true };
    expect(delivery({ status, shipment })).toMatch(/Sudah sampai Kurir reguler \(simulasi\), resi SIM-123/);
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

  it("menyebut kapan Restu memeriksanya lagi, bila ada", () => {
    const followUp = { at: new Date("2026-12-27T02:00:00Z"), note: "cek apakah paketnya sampai" };
    expect(textOf(markupOf(OrderTimeline, { events: [event], followUp }))).toContain("Restu memeriksanya lagi 27 Des 2026, 09.00 WIB. Catatannya: cek apakah paketnya sampai");
    expect(timeline(event)).not.toContain("memeriksanya lagi");
  });
});

describe("tahap pesanan", () => {
  const steps = (change: Partial<OrderView>) => stepsOf({ ...order, ...change }).map(({ label, state }) => `${label} ${state}`);

  it.each<[OrderView["status"], string[]]>([
    ["draft", ["Draf now", "Lunas next", "Disiapkan next", "Dikirim next", "Sampai next"]],
    ["awaiting_payment", ["Draf done", "Belum dibayar now", "Disiapkan next", "Dikirim next", "Sampai next"]],
    ["paid", ["Draf done", "Lunas now", "Disiapkan next", "Dikirim next", "Sampai next"]],
    ["processing", ["Draf done", "Lunas done", "Disiapkan now", "Dikirim next", "Sampai next"]],
    ["shipped", ["Draf done", "Lunas done", "Disiapkan done", "Dikirim now", "Sampai next"]],
    ["delivered", ["Draf done", "Lunas done", "Disiapkan done", "Dikirim done", "Sampai now"]],
  ])("%s", (status, expected) => {
    expect(steps({ status })).toEqual(expected);
  });

  it("yang batal berhenti di sana, tanpa menjanjikan tahap berikutnya", () => {
    expect(steps({ status: "cancelled" })).toEqual(["Draf done", "Dibatalkan now"]);
  });

  it("dana yang kembali menyebut sampai di mana paketnya waktu itu", () => {
    const payment = { ...PAID, isManual: false };
    const shipment = { courier: "simulasi", service: "reguler", waybill: "SIM-123", note: null, isSimulated: true };
    expect(steps({ status: "refunded", payment })).toEqual(["Draf done", "Lunas done", "Direfund now"]);
    expect(steps({ status: "refunded", payment, shipment: { ...shipment, status: "delivered" } })).toEqual(["Draf done", "Lunas done", "Sampai done", "Direfund now"]);
  });

  it("waktunya dari catatan, dan yang tidak tercatat dibiarkan kosong", () => {
    const shipped = { id: "2", at, text: "KTH-1016 dibawa kurir", actor: "system" as const, isApproved: false, action: "order.shipped" };
    const times = stepsOf({ ...order, status: "shipped", payment: { ...PAID, isManual: false }, timeline: [shipped] }).map((step) => step.at);
    expect(times).toEqual([at, at, null, at, null]);
  });

  it("tahap yang sekarang ditandai, dan yang belum disebut belum", () => {
    const html = markupOf(OrderJourney, { steps: stepsOf({ ...order, status: "processing" }), now: at });
    expect(html).toMatch(/<li aria-current="step"[^>]*>(?:(?!<\/li>).)*Disiapkan/);
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(textOf(html)).toMatch(/Disiapkan (?!, belum).*Dikirim , belum .*Sampai , belum/);
  });
});

describe("kelompok pesanan", () => {
  it("tiap status ada di tepat satu kelompok, dan alamat yang menyebutnya membuka kelompok itu", () => {
    expect(ORDER_GROUPS.flatMap(({ statuses }) => statuses).toSorted()).toEqual([...ORDER_STATUSES].toSorted());
    for (const group of ORDER_GROUPS) {
      for (const status of group.statuses) expect(groupOf(status)).toBe(group);
      expect(groupOf(new URL(hrefOf(group), "http://toko").searchParams.get("status"))).toBe(group);
    }
  });

  it("status yang tidak dikenal berarti semua pesanan", () => {
    for (const status of [undefined, "", "semua", ["paid", "draft"]]) expect(groupOf(status)).toBeNull();
  });

  it("hitungannya menjumlahkan semua status di dalamnya", () => {
    const totals = [{ status: "paid" as const, total: 1 }, { status: "processing" as const, total: 2 }, { status: "draft" as const, total: 4 }];
    expect([PACKING, UNPAID, FINISHED].map((group) => countIn(group, totals))).toEqual([3, 4, 0]);
  });
});

describe("bagian daftar pesanan", () => {
  const row = (change: Partial<OrderRow>): OrderRow => ({ code: "KTH-1", status: "paid", totalIdr: 100_000, createdAt: at, customerName: "Dimas Aryo", goods: "2 Cold Brew 1 liter", ...change });
  const section = (group: OrderGroup, orders: OrderRow[], change: { total?: number; isAlone?: boolean } = {}) =>
    markupOf(OrderSection, { group, orders, total: orders.length, isAlone: false, now: at, storeSlug: "toko", billingCommand: "Tagih semuanya.", ...change });

  it("yang perlu dikemas tampil dari yang paling lama menunggu, dengan isi dan tautannya", () => {
    const html = section(PACKING, [row({ code: "KTH-9", status: "processing", goods: "1 Keripik Talas 150 g, 2 Cold Brew 1 liter" }), row({ code: "KTH-8" }), row({ code: "KTH-7", status: "shipped" })]);
    expect(html).toMatch(/href="\/pesanan\/KTH-8".*href="\/pesanan\/KTH-9"/);
    expect(textOf(html)).toMatch(/Perlu dikemas .*2 Cold Brew 1 liter Lunas dipesan baru saja KTH-8 .*1 Keripik Talas 150 g 2 Cold Brew 1 liter Disiapkan dipesan baru saja KTH-9/);
    expect(html).not.toContain("KTH-7");
  });

  it("yang belum dibayar menjumlahkan tagihannya saja, dan bisa langsung minta ditagihkan", () => {
    const shown = textOf(section(UNPAID, [row({ status: "awaiting_payment" }), row({ code: "KTH-2", status: "awaiting_payment", totalIdr: 41_000 }), row({ code: "KTH-3", status: "draft", totalIdr: 900_000 })]));
    expect(shown).toMatch(/Minta Restu menagih .*Rp141\.000 ditunggu dari 2 pesanan\. 1 lagi masih draf, belum ditagih\./);
    expect(shown).toContain("KTH-3");
    expect(textOf(section(UNPAID, [row({ status: "draft" })]))).not.toMatch(/menagih|ditunggu/);
  });

  it("yang selesai diringkas selama di samping kelompok lain, dengan jalan ke semuanya", () => {
    const orders = Array.from({ length: 7 }, (_, index) => row({ code: `KTH-${index}`, status: "delivered" }));
    const brief = section(FINISHED, orders, { total: 12 });
    expect(brief.match(/href="\/pesanan\/KTH-/g)).toHaveLength(5);
    expect(brief).toMatch(/href="\/pesanan\?status=delivered"[^>]*>Lihat semua 12 pesanan/);
    const alone = section(FINISHED, orders, { total: 12, isAlone: true });
    expect(alone.match(/href="\/pesanan\/KTH-/g)).toHaveLength(7);
    expect(alone).not.toContain("Lihat semua");
    expect(textOf(alone)).toContain("Yang tampil 7 pesanan terbaru dari 12.");
    expect(textOf(section(FINISHED, orders, { isAlone: true }))).not.toContain("Yang tampil");
  });
});

it("baris daftar menuju rinciannya, dengan isi dan statusnya", () => {
  const html = markupOf(OrderRows, { orders: [{ code: "KTH-1016", status: "awaiting_payment", totalIdr: 350_000, createdAt: new Date("2026-12-23T07:02:00Z"), customerName: "Dimas Aryo", goods: "5 Kopi Halimun 200 gr" }], now: at });
  expect(html).toContain('href="/pesanan/KTH-1016"');
  for (const text of ["KTH-1016", "Dimas Aryo", "5 Kopi Halimun 200 gr", "Rp350.000", "Belum dibayar dipesan 48 jam lalu"]) expect(textOf(html)).toContain(text);
});
