import { and, asc, desc, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queueEvent } from "@/agent/runtime/events";
import type { RunRef } from "@/agent/runtime/history";
import { receiveEvent } from "@/agent/runtime/inbox";
import { LockLostError } from "@/agent/runtime/locks";
import { TOOLS } from "@/agent/tools/registry";
import type { Tool } from "@/agent/tools/tool";
import { auditLog, customers, idempotencyKeys, orders, payments, products, refunds, shipments } from "@/db/schema";
import { recordShipment } from "@/domain/shipping/shipment";
import { readSales } from "@/domain/store/sales";
import { readToday } from "@/domain/store/today";
import { ProviderError } from "@/integrations/errors";
import { mockPayments } from "@/integrations/payments/mock";
import { mockShipping } from "@/integrations/shipping/mock";
import { call, freshStore, readOrderByCode, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

// Pelanggan meminta uangnya kembali saat kurirnya sudah dipesan. KTH-1015 milik Mbak Intan: 2 cold brew, lunas Rp148.000.
const { inStore, storeId, startRun, tryToStart, readRun, readChat, readApprovals, decide } = freshStore();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

const CODE = "KTH-1015", COLD_BREW = "KTH-CBR-1L";
const reply = { calls: [send("Sudah kuurus ya, Kak.")] };

beforeEach(async () => {
  const conversationId = await inStore(async (tx) => queueEvent(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, CODE)).id, trigger: "payment_event" }));
  const run = await tryToStart(conversationId);
  if (!run) throw new Error("Run peristiwa tidak dibuat.");
  await work(run, script({ calls: [call("book_courier", { order_code: CODE })] }, { calls: [send("Paketnya sedang disiapkan, Kak.", { tracking_for: CODE })] }));
  expect(await readMoney()).toMatchObject({ status: "processing" });
});

async function askForRefund(args: object = {}) {
  const run = await startRun("Maaf, tidak jadi. Uangnya bisa dikembalikan?", "Mbak Intan");
  const llm = script({ calls: [call("issue_refund", { order_code: CODE, ...args })] }, reply);
  await work(run, llm);
  return { run, llm, approve: async () => (await decide({ kind: "approve" }), await work(run, llm)) };
}
const readMoney = () =>
  inStore(async (tx) => {
    const [row] = await tx.select({ id: orders.id, status: orders.status, paymentId: payments.id, refundedIdr: payments.refundedIdr }).from(orders).innerJoin(payments, eq(payments.orderId, orders.id)).where(eq(orders.code, CODE));
    return { ...row, refunds: await tx.select().from(refunds).where(eq(refunds.paymentId, row?.paymentId ?? "")) };
  });
const parcel = async () => (await inStore((tx) => tx.select().from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).where(eq(orders.code, CODE)).orderBy(asc(shipments.createdAt))))[0]?.shipments;
const stock = async () => (await inStore((tx) => tx.select({ stock: products.stock }).from(products).where(eq(products.sku, COLD_BREW))))[0]?.stock ?? 0;
const outputOf = async (run: RunRef, tool = "issue_refund") => {
  const step = (await readRun(run)).steps.findLast((one) => one.type === "tool_result" && one.toolName === tool);
  return step?.type === "tool_result" ? step.payload : undefined;
};
const impactOf = async () => (await readApprovals())[0]?.card.impact;

describe("seluruhnya, selagi paketnya belum dijemput", () => {
  it("kurirnya dibatalkan lebih dulu, lalu dananya kembali, dan barangnya kembali ke stok", async () => {
    const steps: string[] = [];
    const { cancel } = mockShipping, { refund } = mockPayments;
    vi.spyOn(mockShipping, "cancel").mockImplementation((booked) => (steps.push("kurir"), cancel(booked)));
    vi.spyOn(mockPayments, "refund").mockImplementation((request) => (steps.push("uang"), refund(request)));
    const before = await stock();
    const { run, approve } = await askForRefund();
    expect(await impactOf()).toContainEqual({ label: "Kurir", after: "Pemesanannya dibatalkan" });
    expect(steps).toEqual([]);

    await approve();
    expect(steps).toEqual(["kurir", "uang"]);
    expect(await parcel()).toMatchObject({ status: "cancelled", tracking: [{ status: "cancelled", note: "Dibatalkan toko" }] });
    expect(await readMoney()).toMatchObject({ status: "refunded", refundedIdr: 148_000, refunds: [{ status: "succeeded" }] });
    expect(await stock()).toBe(before + 2);
    expect(await outputOf(run)).toMatchObject({ ok: true, data: { refunded_idr: 148_000, simulated: true } });
    const logged = (await inStore((tx) => tx.select({ action: auditLog.action }).from(auditLog))).map(({ action }) => action);
    expect(logged).toEqual(expect.arrayContaining(["order.courier_dropped", "order.refunded"]));
  });

  it("proses yang mati sesudah kurirnya batal dan dananya kembali: dilanjutkan sampai tercatat, tanpa bertanya lagi", async () => {
    const { run, llm } = await askForRefund();
    await decide({ kind: "approve" });
    vi.spyOn(TOOLS.find(({ name }) => name === "issue_refund") as Tool, "run").mockRejectedValueOnce(new LockLostError());
    await work(run, llm);
    expect(await parcel()).toMatchObject({ status: "cancelled" });
    expect(await readMoney()).toMatchObject({ status: "paid", refunds: [] });

    await work(run, llm);
    expect(await outputOf(run)).toMatchObject({ ok: true });
    expect(await readMoney()).toMatchObject({ status: "refunded", refundedIdr: 148_000, refunds: [{ status: "succeeded" }] });
    expect(await readApprovals()).toHaveLength(1);
  });

  it("paketnya telanjur dibawa: dananya belum kembali, dan status paketnya ikut diperbarui", async () => {
    const refund = vi.spyOn(mockPayments, "refund");
    const { run, llm } = await askForRefund();
    await decide({ kind: "approve" });
    await inStore(async (tx) => tx.update(shipments).set({ raw: { mock_status: "in_transit" } }).where(eq(shipments.id, (await parcel())?.id ?? "")));
    await work(run, llm);
    expect(refund).not.toHaveBeenCalled();
    expect(await outputOf(run)).toMatchObject({ ok: false, error: { code: "STALE", message: expect.stringContaining("dananya belum dikembalikan") } });
    expect(await readMoney()).toMatchObject({ status: "shipped", refundedIdr: 0, refunds: [] });
    expect(await parcel()).toMatchObject({ status: "in_transit" });

    // Diminta lagi: sekarang pemilik tahu barangnya di jalan, dan tidak ada kurir yang perlu dibatalkan.
    const again = await askForRefund();
    expect(await impactOf()).toEqual(expect.not.arrayContaining([expect.objectContaining({ label: "Kurir" })]));
    expect(await impactOf()).toContainEqual({ label: "Stok", after: "Tidak berubah, karena barangnya sudah keluar dari toko" });
    await again.approve();
    expect(await readMoney()).toMatchObject({ status: "refunded", refundedIdr: 148_000 });
  });

  it("paket yang sempat dibawa kurir lalu batal: dananya kembali, tetapi stoknya tidak bertambah sendiri", async () => {
    const before = await stock();
    const { id = "" } = (await parcel()) ?? {};
    const tracking = [{ status: "in_transit" as const, note: "Dijemput", at: new Date().toISOString() }, { status: "cancelled" as const, note: "Dimusnahkan kurir", at: new Date().toISOString() }];
    await inStore((tx) => tx.update(shipments).set({ status: "cancelled", tracking }).where(eq(shipments.id, id)));
    await inStore((tx) => tx.update(orders).set({ status: "paid" }).where(eq(orders.code, CODE)));
    const { approve } = await askForRefund();
    expect(await impactOf()).toContainEqual({ label: "Stok", after: "Tidak berubah, karena barangnya sudah keluar dari toko" });
    await approve();
    expect(await readMoney()).toMatchObject({ status: "refunded", refundedIdr: 148_000 });
    expect(await stock()).toBe(before);
  });

  it("kurirnya batal tetapi refund-nya gagal: pesanannya kembali lunas tanpa kurir, dan bisa dicoba lagi", async () => {
    vi.spyOn(mockPayments, "refund").mockRejectedValueOnce(new ProviderError("mock", "uncertain", "TIMEOUT"));
    const { run, approve } = await askForRefund();
    await approve();
    // Tanpa kalimat ini agen dan pemilik mengira tidak ada yang berubah, dan pesanannya tertinggal tanpa kurir.
    expect(await outputOf(run)).toMatchObject({ ok: false, error: { code: "PROVIDER_UNCERTAIN", message: expect.stringContaining(`kurir untuk ${CODE} sudah telanjur dibatalkan`) } });
    expect(await readMoney()).toMatchObject({ status: "paid", refundedIdr: 0, refunds: [] });
    expect(await parcel()).toMatchObject({ status: "cancelled" });
    const again = await askForRefund();
    await again.approve();
    expect(await readMoney()).toMatchObject({ status: "refunded", refundedIdr: 148_000 });
  });

  it("percobaan kedua yang gagal lagi tetap mengingatkan bahwa kurirnya sudah batal", async () => {
    vi.spyOn(mockPayments, "refund").mockRejectedValue(new ProviderError("mock", "rejected", "REFUND_NOT_SUPPORTED"));
    await (await askForRefund()).approve();
    const { run, approve } = await askForRefund();
    await approve();
    expect(await outputOf(run)).toMatchObject({ ok: false, error: { message: expect.stringContaining(`kurir untuk ${CODE} sudah telanjur dibatalkan`) } });
  });

  // Dua run bisa mengurus pesanan yang sama: satu mengembalikan dananya, satu lagi mengirim barangnya.
  it("kurir yang dipesan run lain selagi dananya dikirim: stoknya tidak ditambah, dan pemilik harus diberi tahu", async () => {
    const { id: orderId = "" } = await readMoney();
    await inStore(async (tx) => {
      await tx.update(shipments).set({ status: "cancelled" }).where(eq(shipments.orderId, orderId));
      await tx.update(orders).set({ status: "paid" }).where(eq(orders.id, orderId));
    });
    const { refund } = mockPayments;
    vi.spyOn(mockPayments, "refund").mockImplementationOnce(async (request) => {
      const booking = { provider: "mock", providerRef: `lain-${orderId}`, courier: "simulasi", service: "instan", waybill: null, costIdr: 18_000 } as const;
      await inStore((tx) => recordShipment(tx, { tenantId: storeId(), order: { id: orderId, code: CODE }, booking }));
      return refund(request);
    });
    const before = await stock();
    const { run, approve } = await askForRefund();
    await approve();
    expect(await outputOf(run)).toMatchObject({ ok: true, data: { refunded_idr: 148_000, note: expect.stringMatching(/baru dipesan.*ask_owner/) } });
    expect(await stock()).toBe(before);
  });

  // Pelanggannya meminta uang kembali, jadi "Coba lagi" tidak boleh diam-diam mengirim barangnya.
  it("sesudah refund-nya ditolak penyedia, kurir baru hanya dipesan bila pemilik merestuinya", async () => {
    vi.spyOn(mockPayments, "refund").mockRejectedValueOnce(new ProviderError("mock", "rejected", "REFUND_NOT_SUPPORTED"));
    const bookAt = vi.spyOn(mockShipping, "book");
    await (await askForRefund()).approve();
    expect(await readMoney()).toMatchObject({ status: "paid", refundedIdr: 0 });

    const conversationId = await inStore(async (tx) => queueEvent(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, CODE)).id, trigger: "payment_event" }));
    const run = await tryToStart(conversationId);
    if (!run) throw new Error("Run peristiwa tidak dibuat.");
    await work(run, script({ calls: [call("book_courier", { order_code: CODE })] }, reply));
    expect(bookAt).not.toHaveBeenCalled();
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", toolName: "book_courier", policyReason: expect.stringContaining("dibatalkan toko") });
  });

  it("dari run peristiwa pun bisa diajukan, dan tetap menunggu pemilik", async () => {
    const { id = "" } = await readMoney();
    const conversationId = await inStore((tx) => queueEvent(tx, { tenantId: storeId(), orderId: id, trigger: "shipment_event" }));
    await inStore((tx) => tx.update(shipments).set({ status: "cancelled" }).where(eq(shipments.orderId, id)));
    await inStore((tx) => tx.update(orders).set({ status: "paid" }).where(eq(orders.id, id)));
    const run = await tryToStart(conversationId);
    if (!run) throw new Error("Run peristiwa tidak dibuat.");
    await work(run, script({ calls: [call("issue_refund", { order_code: "KTH-1006" })] }, { calls: [call("issue_refund", { order_code: CODE })] }));
    // KTH-1006 juga milik Mbak Intan, tetapi bukan pesanan yang memicunya (INV-06).
    expect((await readRun(run)).steps.find((step) => step.type === "tool_result")?.payload).toMatchObject({ ok: false });
    expect(await readApprovals()).toMatchObject([{ status: "pending", toolName: "issue_refund", card: { title: `Kembalikan Rp148.000 untuk pesanan ${CODE}` } }]);
  });
});

it("sebagian: kurirnya tetap menjemput, dan pemilik diingatkan mengeluarkan barangnya", async () => {
  const cancel = vi.spyOn(mockShipping, "cancel");
  const { run, approve } = await askForRefund({ items: [{ sku: COLD_BREW, qty: 1 }] });
  expect(await impactOf()).toContainEqual({ label: "Kurir", after: "Tetap menjemput. Keluarkan barang ini dari paketnya" });
  await approve();
  expect(cancel).not.toHaveBeenCalled();
  expect(await outputOf(run)).toMatchObject({ ok: true, data: expect.not.objectContaining({ note: expect.anything() }) });
  expect(await readMoney()).toMatchObject({ status: "processing", refundedIdr: 65_000 });
  expect(await parcel()).toMatchObject({ status: "booked" });
});

describe("refund yang masih diproses penyedianya", () => {
  const refundLater = async () => {
    vi.spyOn(mockPayments, "refund").mockResolvedValue({ refundRef: `rfd-${storeId()}`, status: "pending" });
    const asked = await askForRefund();
    await asked.approve();
    return asked;
  };
  const hear = () => receiveEvent(storeId(), { provider: "mock", eventId: `refund:${storeId()}`, kind: "refund", providerRef: `rfd-${storeId()}` });
  const lastText = async () => (await readChat()).at(-1);

  it("tidak disebut sudah kembali, dan pelanggan dikabari begitu pasti", async () => {
    const { run } = await refundLater();
    expect(await outputOf(run)).toMatchObject({ ok: true, data: { note: expect.stringContaining("sedang dikembalikan") } });
    expect(await readMoney()).toMatchObject({ refunds: [{ status: "pending" }] });
    expect(await hear()).toEqual([]);
    expect(await readMoney()).toMatchObject({ refunds: [{ status: "succeeded" }] });
    expect(await lastText()).toMatchObject({ sender: "system", body: `Dana Rp148.000 untuk ${CODE} sudah dikembalikan, Kak.` });
  });

  it("yang gagal dicatat untuk pemilik, dan pelanggan tidak dibohongi", async () => {
    await refundLater();
    const before = (await readChat()).length;
    vi.spyOn(mockPayments, "getRefund").mockResolvedValue("failed");
    await hear();
    expect(await readMoney()).toMatchObject({ refunds: [{ status: "failed" }] });
    expect(await readChat()).toHaveLength(before);
    const [entry] = await inStore((tx) => tx.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(1));
    expect(entry).toMatchObject({ action: "order.refund_failed", summary: `Refund Rp148.000 untuk ${CODE} gagal di penyedianya` });
  });

  it("yang gagal tidak mengurangi omzet dan belanja pelanggannya, karena uangnya masih di toko", async () => {
    const money = () =>
      inStore(async (tx) => {
        const [customer] = await tx.select().from(customers).where(eq(customers.displayName, "Mbak Intan"));
        const { total } = await readSales(tx, { from: "2020-01-01", to: "2040-01-01" });
        return [(await readToday(tx, new Date(0))).incomeIdr, total.incomeIdr, customer?.totalSpentIdr ?? 0];
      });
    const before = await money();
    await refundLater();
    expect(await money()).toEqual(before.map((idr) => idr - 148_000));
    vi.spyOn(mockPayments, "getRefund").mockResolvedValue("failed");
    await hear();
    expect(await money()).toEqual(before);
  });

  it("yang belum juga pasti tidak mengubah apa pun, dan kabar kedua tidak mengulang", async () => {
    await refundLater();
    const before = (await readChat()).length;
    const state = vi.spyOn(mockPayments, "getRefund").mockResolvedValue("pending");
    await hear();
    expect(await readMoney()).toMatchObject({ refunds: [{ status: "pending" }] });
    expect(await readChat()).toHaveLength(before);
    state.mockResolvedValue("succeeded");
    const next = (id: string) => receiveEvent(storeId(), { provider: "mock", eventId: `${id}:${storeId()}`, kind: "refund", providerRef: `rfd-${storeId()}` });
    await next("dua");
    const length = (await readChat()).length;
    await next("tiga");
    expect(await readChat()).toHaveLength(length);
  });
});

// Xendit tidak mengenali permintaan refund yang kembar, jadi penjagaannya ada di sisi Restu.
describe("penyedia yang tidak mengenali refund kembar", () => {
  const keys = () => inStore((tx) => tx.select().from(idempotencyKeys).where(like(idempotencyKeys.key, "refund:%")));
  beforeEach(() => {
    mockPayments.recognizesRepeatedRefund = false;
    return () => void (mockPayments.recognizesRepeatedRefund = true);
  });

  it("jawabannya disimpan, jadi run yang terputus sesudahnya tidak mengirim uang dua kali", async () => {
    const refund = vi.spyOn(mockPayments, "refund");
    const { approve } = await askForRefund();
    await approve();
    const { paymentId = "", refunds: [recorded] } = await readMoney();
    expect(await keys()).toMatchObject([{ key: `refund:${paymentId}`, result: { refundRef: recorded?.providerRef, status: "succeeded" } }]);

    // Pencatatannya hilang, seolah pekerjanya mati tepat sesudah penyedianya menjawab.
    await inStore(async (tx) => {
      await tx.update(payments).set({ status: "paid", refundedIdr: 0 }).where(eq(payments.id, paymentId));
      await tx.update(orders).set({ status: "paid" }).where(and(eq(orders.code, CODE)));
    });
    const [{ key = "" } = {}] = await keys();
    expect(key).toBe(`refund:${paymentId}`);
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it("kartu kedua dengan nominal lain mencatat nominal yang benar-benar sudah terkirim", async () => {
    const refund = vi.spyOn(mockPayments, "refund");
    await (await askForRefund()).approve();
    const { paymentId = "" } = await readMoney();
    await owner`delete from refunds where payment_id = ${paymentId}`;
    await inStore(async (tx) => {
      await tx.update(payments).set({ status: "paid", refundedIdr: 0 }).where(eq(payments.id, paymentId));
      await tx.update(orders).set({ status: "paid" }).where(eq(orders.code, CODE));
    });

    const { run, llm } = await askForRefund();
    await decide({ kind: "approve", value: 100_000 });
    await work(run, llm);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(await readMoney()).toMatchObject({ refundedIdr: 148_000, refunds: [{ amountIdr: 148_000 }] });
    expect(await outputOf(run)).toMatchObject({ ok: true, data: { refunded_idr: 148_000, note: expect.stringMatching(/Rp148\.000 .*bukan Rp100\.000.*ask_owner/) } });
  });

  it("yang tidak pasti dikerjakan tidak diulang sendiri; pemilik yang memeriksanya", async () => {
    const refund = vi.spyOn(mockPayments, "refund").mockRejectedValueOnce(new ProviderError("mock", "uncertain", "TIMEOUT"));
    const first = await askForRefund();
    await first.approve();
    const second = await askForRefund();
    await second.approve();
    expect(refund).toHaveBeenCalledTimes(1);
    expect(await outputOf(second.run)).toMatchObject({ ok: false });
    expect(await readMoney()).toMatchObject({ refundedIdr: 0, refunds: [] });
  });

  // Kurirnya sudah dibatalkan sebelum refund-nya dikirim, jadi pesanannya kembali lunas tanpa kurir dan bisa dicoba lagi.
  it("selama uangnya mungkin sudah keluar, kurir baru tidak dipesan", async () => {
    vi.spyOn(mockPayments, "refund").mockRejectedValueOnce(new ProviderError("mock", "uncertain", "TIMEOUT"));
    const bookAt = vi.spyOn(mockShipping, "book");
    await (await askForRefund()).approve();
    expect(await readMoney()).toMatchObject({ status: "paid", refundedIdr: 0 });

    const conversationId = await inStore(async (tx) => queueEvent(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, CODE)).id, trigger: "payment_event" }));
    const run = await tryToStart(conversationId);
    if (!run) throw new Error("Run peristiwa tidak dibuat.");
    await work(run, script({ calls: [call("book_courier", { order_code: CODE })] }, reply));
    expect(await outputOf(run, "book_courier")).toMatchObject({ ok: false, error: { code: "POLICY_DENIED", message: expect.stringContaining("belum diketahui hasilnya") } });
    expect(bookAt).not.toHaveBeenCalled();
  });
});
