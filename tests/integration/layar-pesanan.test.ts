import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { workOn } from "@/agent/runtime/triggers";
import { orders, payments, refunds } from "@/db/schema";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { readOrder } from "@/domain/orders/detail";
import { countOrders, listStoreOrders } from "@/domain/orders/list";
import { freshStore } from "./agent-helpers";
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
