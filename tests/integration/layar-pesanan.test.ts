import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { receiveEvent } from "@/agent/runtime/inbox";
import { simulateStep } from "@/agent/runtime/simulate";
import { workOn } from "@/agent/runtime/triggers";
import { orders, payments, refunds } from "@/db/schema";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { cancelOrder } from "@/domain/orders/cancel";
import { readOrder } from "@/domain/orders/detail";
import { countOrders, listOrdersByStatus, listStoreOrders } from "@/domain/orders/list";
import { freshStore, readOrderByCode } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, say, decide } = freshStore();
const open = async (code: string) => {
  const order = await inStore((tx) => readOrder(tx, code));
  if (!order) throw new Error("Pesanan tidak ditemukan.");
  return order;
};
const answer = async (text: string, name?: string) => {
  const conversation = { tenantId: storeId(), ...(await say(text, name)) };
  await workOn(conversation);
  return conversation;
};

describe("daftar pesanan", () => {
  it("yang terbaru di atas, dengan pelanggan dan isinya", async () => {
    await answer(FIRST_SCENARIO.text);
    const all = await inStore((tx) => listStoreOrders(tx, null));
    expect(all).toHaveLength(16);
    expect(all[0]).toMatchObject({ code: "KTH-1016", status: "awaiting_payment", customerName: "Sari Wulandari", totalIdr: 204_000, goods: expect.stringMatching(/2 .*Halimun.*, 1 .*Talas|1 .*Talas.*, 2 .*Halimun/) });
    expect(all[1]).toMatchObject({ code: "KTH-1015", customerName: "Mbak Intan" });
  });

  it("bisa disaring, dan hanya status yang ada pesanannya yang dihitung", async () => {
    expect((await inStore((tx) => listStoreOrders(tx, "awaiting_payment"))).map(({ code }) => code)).toEqual(["KTH-1014", "KTH-1012", "KTH-1011"]);
    expect(await inStore((tx) => listStoreOrders(tx, "refunded"))).toEqual([]);
    expect(await inStore(countOrders)).toEqual([
      { status: "awaiting_payment", total: 3 },
      { status: "paid", total: 1 },
      { status: "shipped", total: 2 },
      { status: "delivered", total: 9 },
    ]);
  });
});

describe("daftar pesanan per status", () => {
  const read = (...statuses: Parameters<typeof listStoreOrders>[1][]) => inStore((tx) => listOrdersByStatus(tx, statuses.length > 0 ? (statuses as never) : null));

  it("tagihan lama tetap terbaca walau sesudahnya ada seratus pesanan lain", async () => {
    await owner`insert into orders select (jsonb_populate_record(o, jsonb_build_object('id', gen_random_uuid(), 'code', 'KTH-' || 5000 + n, 'created_at', now()))).*
      from orders o, generate_series(1, 100) n where o.tenant_id = ${storeId()} and o.code = 'KTH-1010'`;
    const { totals, orders: all } = await read();
    const codes = all.map(({ code }) => code);
    expect(codes).toEqual(expect.arrayContaining(["KTH-1011", "KTH-1012", "KTH-1014"]));
    expect(all.map(({ createdAt }) => createdAt.getTime())).toEqual(all.map(({ createdAt }) => createdAt.getTime()).toSorted((a, b) => b - a));
    expect(totals).toContainEqual({ status: "shipped", total: 102 });
  });

  it("dengan saringan, hanya status itu yang dibaca, dan jumlah yang lain tetap diketahui", async () => {
    const { totals, orders: found } = await read("paid", "shipped");
    expect(new Set(found.map(({ status }) => status))).toEqual(new Set(["paid", "shipped"]));
    expect(totals.map(({ status }) => status)).toEqual(["awaiting_payment", "paid", "shipped", "delivered"]);
  });
});

describe("rincian pesanan", () => {
  it("menyebut barang, tagihan, alamat, dan pelaku tiap langkahnya", async () => {
    const { conversationId } = await answer(FIRST_SCENARIO.text);
    expect(await open("KTH-1016")).toMatchObject({
      status: "awaiting_payment",
      customer: { name: "Sari Wulandari" },
      conversationId,
      items: expect.arrayContaining([expect.objectContaining({ qty: 2, note: expect.any(String) })]),
      totalIdr: 204_000,
      shipping: { address: { postalCode: "12810" } },
      payment: { status: "pending", isSimulated: true, url: expect.stringContaining("/bayar/") },
      refund: null,
      shipment: null,
      timeline: [
        { actor: "agent", isApproved: false, action: "order.draft_saved" },
        { actor: "agent", isApproved: false, action: "order.billed" },
      ],
    });
  });

  it("aksi yang direstui menyertakan permintaan dan keputusannya", async () => {
    const conversation = await answer(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    await decide({ kind: "approve" });
    await workOn(conversation);
    const { timeline, discountPct } = await open("KTH-1016");
    expect(discountPct).toBe(20);
    expect(timeline.map(({ action, actor, isApproved }) => [action, actor, isApproved])).toEqual([
      ["order.draft_saved", "agent", false],
      ["approval.requested", "agent", false],
      ["approval.approved", "owner", false],
      ["order.discounted", "agent", true],
      ["order.billed", "agent", false],
    ]);
  });

  it("pesanan lama yang tidak punya audit dirangkai dari tabelnya, tanpa mengarang pelakunya", async () => {
    const { timeline, shipment } = await open("KTH-1010");
    expect(shipment).toMatchObject({ waybill: expect.stringMatching(/^SIM-/), status: "in_transit", isSimulated: true });
    expect(timeline.map(({ text, actor }) => [text, actor])).toEqual([
      ["Pesanan dibuat", null],
      ["Pembayaran Rp369.000 diterima", null],
      [expect.stringMatching(/^Paket diserahkan ke kurir, resi SIM-/), null],
    ]);
  });

  it("tiap kabar kiriman disebut sekali, dengan pelakunya", async () => {
    const conversation = await answer(FIRST_SCENARIO.text);
    await simulateStep(storeId(), { orderCode: "KTH-1016", step: "pay" });
    await workOn(conversation);
    expect((await open("KTH-1016")).shipment).toMatchObject({ status: "booked", waybill: expect.stringMatching(/^SIM-/), note: null });
    for (const step of ["in_transit", "delivered"] as const) await simulateStep(storeId(), { orderCode: "KTH-1016", step });
    const { shipment, timeline } = await open("KTH-1016");
    expect(shipment).toMatchObject({ status: "delivered", note: "Sudah diterima" });
    expect(timeline.map(({ action, actor }) => [action, actor])).toEqual([
      ["order.draft_saved", "agent"],
      ["order.billed", "agent"],
      ["order.paid", "system"],
      ["order.courier_booked", "agent"],
      ["order.receipt_issued", "agent"],
      ["order.shipped", "system"],
      ["order.delivered", "system"],
    ]);
  });

  it("kurir pesanan contoh yang batal lalu diganti tetap terbaca berurutan", async () => {
    const [conversationId = ""] = await simulateStep(storeId(), { orderCode: "KTH-1010", step: "cancelled" });
    expect((await open("KTH-1010")).shipment).toMatchObject({ status: "cancelled", note: "Dibatalkan kurir" });
    await workOn({ tenantId: storeId(), conversationId });
    await decide({ kind: "approve" }); // Paketnya sudah meninggalkan toko, jadi gantinya menunggu restu.
    await workOn({ tenantId: storeId(), conversationId });
    const { timeline } = await open("KTH-1010");
    expect(timeline.map(({ text, actor }) => [text, actor])).toEqual([
      ["Pesanan dibuat", null],
      ["Pembayaran Rp369.000 diterima", null],
      [expect.stringMatching(/^Paket diserahkan ke kurir, resi SIM-/), null],
      ["Kiriman KTH-1010 dibatalkan kurir", "system"],
      ["Minta izin: Pesan kurir untuk pesanan KTH-1010", "agent"],
      ["Disetujui: Pesan kurir untuk pesanan KTH-1010", "owner"],
      [expect.stringMatching(/^Kurir \w+ \(simulasi\) dipesan untuk KTH-1010/), "agent"],
    ]);
  });

  it("pembayaran yang masuk sesudah pesanannya batal disebut sekali", async () => {
    await answer(FIRST_SCENARIO.text);
    const providerRef = await inStore(async (tx) => {
      const { id: orderId } = await readOrderByCode(tx, "KTH-1016");
      await cancelOrder(tx, { tenantId: storeId(), orderId, actor: "system", why: "uji" });
      const [bill] = await tx.update(payments).set({ raw: { mock_status: "paid" } }).where(eq(payments.orderId, orderId)).returning();
      return bill?.providerRef ?? "";
    });
    await receiveEvent(storeId(), { provider: "mock", eventId: `uji:${providerRef}`, kind: "payment", providerRef });
    const { timeline } = await open("KTH-1016");
    expect(timeline.map(({ text }) => text).filter((text) => text.startsWith("Pembayaran"))).toEqual(["Pembayaran KTH-1016 Rp204.000 masuk sesudah pesanannya dibatalkan"]);
  });

  it("menyebut dana yang sudah kembali beserta barangnya", async () => {
    await inStore(async (tx) => {
      const [bill] = await tx.select({ id: payments.id }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1010"));
      await tx.insert(refunds).values({ tenantId: storeId(), paymentId: bill?.id ?? "", amountIdr: 65_000, items: [{ sku: "KTH-X", name: "Kopi Uji", qty: 1 }], reason: "Bungkusnya sobek", providerRef: "uji" });
    });
    expect(await open("KTH-1010")).toMatchObject({ refund: { amountIdr: 65_000, goods: "1 Kopi Uji", reason: "Bungkusnya sobek", status: "succeeded" } });
  });

  it("kode yang tidak ada di toko ini tidak ditemukan", async () => {
    await owner`update orders set code = 'KTH-2000' where tenant_id = ${storeId()} and code = 'KTH-1010'`;
    expect(await inStore((tx) => readOrder(tx, "KTH-1010"))).toBeNull();
  });
});
