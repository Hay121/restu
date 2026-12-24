import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { and, asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { conversations, customers, orders, products, shippingQuotes, stockMovements } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { createSandbox } from "@/domain/demo/sandbox";
import { attachProducts } from "@/domain/catalog/find";
import { cancelExpiredDrafts } from "@/domain/orders/cancel";
import { upsertDraftOrder, type DraftRequest } from "@/domain/orders/draft";
import { findCustomerOrder } from "@/domain/orders/find";
import { measureParcel, saveQuotes } from "@/domain/shipping/quotes";
import { mockShipping } from "@/integrations/shipping/mock";
import { addHours } from "@/lib/time";
import { cleanUp } from "./helpers";

const stores: { id: string }[] = [];
let tenantId: string;
let sari: { conversationId: string; customerId: string };

beforeEach(async () => {
  const sandbox = await createSandbox();
  tenantId = sandbox.tenantId;
  stores.push({ id: tenantId });
  sari = await openConversation("Sari Wulandari");
});
afterAll(() => cleanUp(...stores));

const TEBET = { recipient: "Sari", street: "Jl. Contoh No. 7", city: "Tebet, Jakarta Selatan", postalCode: "12810" };
const HALIMUN = { sku: "KTH-HLM-200", qty: 2, note: "giling halus" };
const KERIPIK = { sku: "KTH-KTL-150", qty: 1 };

async function openConversation(name: string) {
  return withTenant(tenantId, async (tx) => {
    const [customer] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, name));
    const customerId = customer?.id ?? "";
    const [conversation] = await tx.insert(conversations).values({ tenantId, customerId, channel: "sim" }).returning();
    return { conversationId: conversation?.id ?? "", customerId };
  });
}

// Meminta ongkir ke penyedia simulasi lalu menyimpannya, sama seperti yang dilakukan tool check_shipping_rates.
async function quoteFor(items: DraftRequest["items"], destPostal: string, service = "reguler", now = new Date()) {
  const parcel = measureParcel(await withTenant(tenantId, (tx) => attachProducts(tx, items)));
  const trip = { originPostal: "16122", destPostal, weightGram: parcel.weightGram };
  const rates = await mockShipping.getRates({ ...trip, valueIdr: parcel.valueIdr });
  const saved = await withTenant(tenantId, (tx) => saveQuotes(tx, { tenantId, provider: "mock", ...trip }, rates, now));
  return saved.find((quote) => quote.service === service)?.id ?? "tidak ada";
}

const draft = (request: Partial<DraftRequest> & Pick<DraftRequest, "items">, who = sari) =>
  withTenant(tenantId, (tx) => upsertDraftOrder(tx, { tenantId, ...who, now: new Date(), ...request }));

const completeDraft = async () =>
  draft({ items: [HALIMUN, KERIPIK], destination: TEBET, shippingQuoteId: await quoteFor([HALIMUN, KERIPIK], "12810") });

const stockOf = (sku: string) =>
  withTenant(tenantId, async (tx) => {
    const [product] = await tx.select({ stock: products.stock, reserved: products.reserved }).from(products).where(eq(products.sku, sku));
    return product;
  });

// Setiap perubahan stok punya catatannya, jadi jumlah catatan selalu sama dengan angka di produk.
async function expectStockBookToBalance() {
  const { rows, movements } = await withTenant(tenantId, async (tx) => ({
    rows: await tx.select().from(products),
    movements: await tx.select().from(stockMovements),
  }));
  for (const product of rows) {
    const total = (isReservation: boolean) =>
      movements
        .filter((move) => move.productId === product.id && ["reserve", "release"].includes(move.reason) === isReservation)
        .reduce((sum, move) => sum + move.delta, 0);
    expect({ stock: total(false), reserved: total(true) }, product.sku).toEqual({ stock: product.stock, reserved: product.reserved });
  }
}

describe("draf pesanan", () => {
  it("memakai harga katalog dan ongkir dari kutipan, lalu mereservasi stok", async () => {
    const order = await completeDraft();

    expect(order).toMatchObject({
      code: "KTH-1016",
      subtotalIdr: 192_000,
      shippingCostIdr: 12_000,
      totalIdr: 204_000,
      missing: [],
      items: [
        { sku: "KTH-HLM-200", qty: 2, unitPriceIdr: 85_000, note: "giling halus" },
        { sku: "KTH-KTL-150", qty: 1, unitPriceIdr: 22_000 },
      ],
    });
    expect(await stockOf("KTH-HLM-200")).toEqual({ stock: 24, reserved: 3 }); // 1 sudah direservasi pesanan Fajar.
    await expectStockBookToBalance();
  });

  it("menyebut yang masih kurang sebelum bisa ditagih", async () => {
    expect((await draft({ items: [HALIMUN] })).missing).toEqual(["alamat tujuan", "ongkir"]);
    expect((await draft({ items: [HALIMUN], destination: TEBET })).missing).toEqual(["ongkir"]);
  });

  it("menulis ulang draf yang sama saat pelanggan berubah pikiran", async () => {
    const first = await completeDraft();
    const second = await draft({ items: [{ sku: "KTH-HLM-200", qty: 1 }, { sku: "KTH-DRP-10", qty: 2 }] });

    expect(second).toMatchObject({ id: first.id, code: first.code, subtotalIdr: 235_000, totalIdr: 235_000 });
    expect(await stockOf("KTH-HLM-200")).toEqual({ stock: 24, reserved: 2 });
    expect(await stockOf("KTH-KTL-150")).toEqual({ stock: 50, reserved: 2 }); // Reservasi lama Fajar tetap ada.
    expect(await stockOf("KTH-DRP-10")).toEqual({ stock: 30, reserved: 3 });
    await expectStockBookToBalance();
  });

  it("menjumlahkan barang yang sama dengan catatan berbeda", async () => {
    await draft({ items: [{ sku: "KTH-GYO-200", qty: 2 }] }); // Reservasi milik draf ini sendiri boleh dipakai lagi.
    const order = await draft({
      items: [
        { sku: "KTH-GYO-200", qty: 2, note: "giling halus" },
        { sku: "KTH-GYO-200", qty: 1, note: "biji utuh" },
      ],
    });
    expect(order.items).toHaveLength(2);
    expect(await stockOf("KTH-GYO-200")).toEqual({ stock: 3, reserved: 3 });
  });

  it.each([
    ["stok kurang", { items: [{ sku: "KTH-GYO-200", qty: 4 }] }, "OUT_OF_STOCK", /tersedia 3/],
    ["dua baris yang jumlahnya melebihi stok", { items: [{ sku: "KTH-GYO-200", qty: 2 }, { sku: "KTH-GYO-200", qty: 2 }] }, "OUT_OF_STOCK", /tersedia 3/],
    ["produk habis", { items: [{ sku: "KTH-TMB-350", qty: 1 }] }, "OUT_OF_STOCK", /tersedia 0/],
    ["SKU karangan", { items: [{ sku: "KTH-XXX", qty: 1 }] }, "UNKNOWN_SKU", /KTH-XXX/],
    ["cold brew ke Surabaya", { items: [{ sku: "KTH-CBR-1L", qty: 2 }], destination: { ...TEBET, postalCode: "60281" } }, "NOT_DELIVERABLE", /16/],
  ])("menolak %s tanpa meninggalkan apa pun", async (_case, request, code, message) => {
    await expect(draft(request)).rejects.toMatchObject({ code, message: expect.stringMatching(message) });

    const drafts = await withTenant(tenantId, (tx) => tx.select().from(orders).where(eq(orders.status, "draft")));
    expect(drafts).toEqual([]);
    await expectStockBookToBalance();
  });

  it("produk yang tidak dijual lagi tidak bisa dipesan", async () => {
    await withTenant(tenantId, (tx) => tx.update(products).set({ isActive: false }).where(eq(products.sku, "KTH-GYO-200")));
    await expect(draft({ items: [{ sku: "KTH-GYO-200", qty: 1 }] })).rejects.toMatchObject({ code: "UNKNOWN_SKU" });
  });

  it("yang menunggu kunci produk melihat stok yang sudah berkurang (INV-07)", async () => {
    const dimas = await openConversation("Dimas Aryo");
    const gayo = (qty: number) => [{ sku: "KTH-GYO-200", qty }];
    await draft({ items: gayo(1) });
    await draft({ items: gayo(1) }, dimas);
    const { late } = await withTenant(tenantId, async (tx) => {
      await upsertDraftOrder(tx, { tenantId, ...sari, now: new Date(), items: gayo(2) });
      const late = draft({ items: gayo(2) }, dimas).catch((error) => error);
      await sleep(300); // Transaksi ini masih memegang kuncinya saat draf Dimas mulai.
      return { late };
    });
    expect(await late).toMatchObject({ code: "OUT_OF_STOCK" });
  });

  it("dua percakapan yang berebut barang terakhir tidak bisa sama-sama menang", async () => {
    const dimas = await openConversation("Dimas Aryo");
    const items = [{ sku: "KTH-GYO-200", qty: 2 }];
    const results = await Promise.allSettled([draft({ items }), draft({ items }, dimas)]);

    expect(results.map((result) => result.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(await stockOf("KTH-GYO-200")).toEqual({ stock: 3, reserved: 2 });
    await expectStockBookToBalance();
  });

  it("dua percakapan pelanggan yang sama tidak bisa membuka dua pesanan sekaligus", async () => {
    const elsewhere = await withTenant(tenantId, async (tx) => {
      const [conversation] = await tx.insert(conversations).values({ tenantId, customerId: sari.customerId, channel: "telegram" }).returning();
      return { ...sari, conversationId: conversation?.id ?? "" };
    });
    // Percakapan kedua mulai saat draf pertama sudah ditulis tetapi belum tersimpan, jadi keduanya merasa sendirian.
    const first = withTenant(tenantId, async (tx) => {
      await upsertDraftOrder(tx, { tenantId, ...sari, now: new Date(), items: [HALIMUN] });
      await sleep(300);
    });
    await sleep(100);
    await expect(draft({ items: [KERIPIK] }, elsewhere)).rejects.toThrow();
    await first;
    const open = await withTenant(tenantId, (tx) =>
      tx.select().from(orders).where(and(eq(orders.customerId, sari.customerId), eq(orders.status, "draft"))),
    );
    expect(open).toHaveLength(1);
    await expectStockBookToBalance();
  });

  it("draf yang ditinggal melepas stoknya setelah masa berlakunya habis", async () => {
    await completeDraft();
    const cancelAt = (now: Date) => withTenant(tenantId, (tx) => cancelExpiredDrafts(tx, tenantId, now));

    await cancelAt(addHours(new Date(), 1));
    expect(await stockOf("KTH-HLM-200")).toEqual({ stock: 24, reserved: 3 });
    await cancelAt(addHours(new Date(), 3));
    expect(await stockOf("KTH-HLM-200")).toEqual({ stock: 24, reserved: 1 });
    await expectStockBookToBalance();
  });

  // Pembersihan berjalan di awal setiap run, jadi bisa bertepatan dengan run lain yang masih mengerjakan drafnya.
  it("draf yang sedang diperbarui tidak ikut dibatalkan", async () => {
    const { id } = await draft({ items: [HALIMUN], now: addHours(new Date(), -3) });
    let sweep: Promise<void> | undefined;
    await withTenant(tenantId, async (tx) => {
      await upsertDraftOrder(tx, { tenantId, ...sari, now: new Date(), items: [KERIPIK] });
      sweep = withTenant(tenantId, (other) => cancelExpiredDrafts(other, tenantId, new Date()));
      await sleep(200); // Pembersihannya sudah berjalan dan menunggu transaksi ini selesai.
    });
    await sweep;
    const [order] = await withTenant(tenantId, (tx) => tx.select().from(orders).where(eq(orders.id, id)));
    expect(order?.status).toBe("draft");
    await expectStockBookToBalance();
  });

  // Semua barang dikunci sekaligus menurut urutan id. Tanpa itu, dua transaksi bisa memegang satu barang dan saling
  // menunggu barang yang lain. Yoga memesan keduanya. Lawannya melepas barang kedua dulu, baru menyentuh yang pertama.
  describe("tidak saling mengunci dengan draf baru yang barangnya sama", () => {
    let first: string;
    let second: string;
    beforeEach(async () => {
      const skus = await withTenant(tenantId, (tx) =>
        tx.select({ sku: products.sku }).from(products).where(inArray(products.sku, [HALIMUN.sku, KERIPIK.sku])).orderBy(asc(products.id)),
      );
      [first, second] = skus.map(({ sku }) => sku) as [string, string];
    });
    const one = (sku: string) => ({ items: [{ sku, qty: 1 }] });

    // Barang pertama ditahan dulu, supaya Yoga pasti mengantre di sana sebelum lawannya mulai.
    async function race(rival: () => Promise<unknown>) {
      const yoga = await openConversation("Yoga Pratama");
      let work: Promise<PromiseSettledResult<unknown>[]> | undefined;
      await withTenant(tenantId, async (blocker) => {
        await blocker.select().from(products).where(eq(products.sku, first)).for("update");
        const both = draft({ items: [{ sku: first, qty: 1 }, { sku: second, qty: 1 }] }, yoga);
        await sleep(200);
        work = Promise.allSettled([both, rival()]);
        await sleep(200);
      });
      expect((await work)?.map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
      await expectStockBookToBalance();
    }

    it("pembersihan dua draf yang ditinggal", async () => {
      const dimas = await openConversation("Dimas Aryo");
      const longAgo = addHours(new Date(), -3);
      const drafts = [
        { who: sari, ...(await draft({ ...one(first), now: longAgo })) },
        { who: dimas, ...(await draft({ ...one(first), now: longAgo }, dimas)) },
      ].toSorted((a, b) => (a.id < b.id ? -1 : 1));
      await draft({ ...one(second), now: longAgo }, drafts[0]?.who); // Yang dibatalkan lebih dulu berisi barang kedua.
      await race(() => withTenant(tenantId, (tx) => cancelExpiredDrafts(tx, tenantId, new Date())));
    });
  });

  it("pesanan pelanggan lain dianggap tidak ada (INV-06)", async () => {
    const { code } = await completeDraft();
    const dimas = await openConversation("Dimas Aryo");
    const find = (customerId: string) => withTenant(tenantId, (tx) => findCustomerOrder(tx, { code, customerId }));

    expect(await find(sari.customerId)).toMatchObject({ code });
    await expect(find(dimas.customerId)).rejects.toMatchObject({ code: "UNKNOWN_ORDER" });
  });
});

describe("kutipan ongkir (INV-01)", () => {
  it("harus untuk tujuan, berat, dan layanan yang sama", async () => {
    const quote = await quoteFor([HALIMUN], "12810");
    const attempts: [Partial<DraftRequest> & Pick<DraftRequest, "items">, string][] = [
      [{ items: [HALIMUN], destination: { ...TEBET, postalCode: "60281" }, shippingQuoteId: quote }, "QUOTE_MISMATCH"],
      [{ items: [{ ...HALIMUN, qty: 9 }], destination: TEBET, shippingQuoteId: quote }, "QUOTE_MISMATCH"],
      [{ items: [HALIMUN], destination: TEBET, shippingQuoteId: randomUUID() }, "UNKNOWN_QUOTE"],
      [{ items: [HALIMUN], destination: TEBET, shippingQuoteId: "karangan-model" }, "UNKNOWN_QUOTE"],
    ];
    for (const [request, code] of attempts) await expect(draft(request)).rejects.toMatchObject({ code });
  });

  it("tidak bisa dipakai setelah kedaluwarsa", async () => {
    const yesterday = await quoteFor([HALIMUN], "12810", "reguler", addHours(new Date(), -25));
    await expect(draft({ items: [HALIMUN], destination: TEBET, shippingQuoteId: yesterday })).rejects.toMatchObject({
      code: "QUOTE_EXPIRED",
    });
  });

  it("produk yang hanya boleh dikirim instan menolak ongkir reguler", async () => {
    const items = [{ sku: "KTH-CBR-1L", qty: 1 }];
    const destination = { ...TEBET, postalCode: "16680" };
    const regular = draft({ items, destination, shippingQuoteId: await quoteFor(items, "16680", "reguler") });
    await expect(regular).rejects.toMatchObject({ code: "NOT_DELIVERABLE" });

    const instant = await draft({ items, destination, shippingQuoteId: await quoteFor(items, "16680", "instan") });
    expect(instant.totalIdr).toBe(83_000);
  });

  it("milik toko lain tidak dikenal", async () => {
    const other = await createSandbox();
    stores.push({ id: other.tenantId });
    const quote = await quoteFor([HALIMUN], "12810");
    const attempt = withTenant(other.tenantId, async (tx) => tx.select().from(shippingQuotes).where(eq(shippingQuotes.id, quote)));
    expect(await attempt).toEqual([]);
  });
});
