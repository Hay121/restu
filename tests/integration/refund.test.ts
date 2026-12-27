import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { TOOLS } from "@/agent/tools/registry";
import type { Tool } from "@/agent/tools/tool";
import { LockLostError } from "@/agent/runtime/locks";
import { startMission } from "@/agent/runtime/missions";
import { auditLog, customers, orders, payments, products, refunds, stockMovements } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { recordRefund } from "@/domain/payments/refund";
import { recordShipment } from "@/domain/shipping/shipment";
import { ProviderError } from "@/integrations/errors";
import { mockPayments } from "@/integrations/payments/mock";
import { xenditPayments } from "@/integrations/payments/xendit";
import { env } from "@/lib/env";
import { call, freshStore, readOrderByCode, script, send, work } from "./agent-helpers";

const { inStore, storeId, startRun, readRun, resultsOf, readApprovals, setMandate, decide } = freshStore();
const reply = { calls: [send("Siap, Kak.")] };
const COLD_BREW = "KTH-CBR-1L", HALIMUN = "KTH-HLM-200";

// Mbak Intan: KTH-1015 berisi 2 cold brew, lunas Rp148.000 termasuk ongkir, dan belum dikirim.
// Dimas: KTH-1008 berisi 3 Halimun dengan diskon 10%, lunas Rp239.500 termasuk ongkir Rp10.000, dan sudah sampai.
async function askForRefund(name: string, args: object) {
  const run = await startRun("Uangnya bisa dikembalikan?", name);
  const llm = script({ calls: [call("issue_refund", args)] }, reply);
  await work(run, llm);
  return { run, llm, resume: () => work(run, llm) };
}

const readMoney = (code: string) =>
  inStore(async (tx) => {
    const [row] = await tx
      .select({ status: orders.status, paymentId: payments.id, refundedIdr: payments.refundedIdr, spentIdr: customers.totalSpentIdr })
      .from(orders)
      .innerJoin(payments, eq(payments.orderId, orders.id))
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .where(eq(orders.code, code));
    return { ...row, refunds: await tx.select().from(refunds).where(eq(refunds.paymentId, row?.paymentId ?? "")) };
  });
const stockOf = async (sku: string) =>
  (await inStore((tx) => tx.select({ stock: products.stock, reserved: products.reserved }).from(products).where(eq(products.sku, sku))))[0];

describe("B-06: refund pesanan yang belum dikirim", () => {
  it("menunggu pemilik, dan kartunya menyebut semua akibatnya", async () => {
    const callProvider = vi.spyOn(mockPayments, "refund");
    const { run } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });

    expect((await readRun(run)).status).toBe("waiting_approval");
    expect(callProvider).not.toHaveBeenCalled();
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "paid", refundedIdr: 0, refunds: [] });
    const [approval] = await readApprovals();
    expect(approval).toMatchObject({ ruleId: "MND-RFND", policyReason: "Setiap refund perlu restu." });
    expect(approval?.card).toEqual({
      title: "Kembalikan Rp148.000 untuk pesanan KTH-1015",
      button: "Kembalikan",
      risk: "tinggi",
      undo: "Tidak bisa dibatalkan.",
      impact: [
        { label: "Barang", after: "2 Cold Brew 1 liter" },
        { label: "Dibayar pelanggan", after: "Rp148.000" },
        { label: "Stok", after: "Barangnya kembali ke stok, karena belum dikirim" },
        { label: "Pesanan", after: "Ditutup" },
      ],
      evidence: ["Mbak Intan: 6 pesanan, total belanja Rp868.000", "Dibayar 2 jam lalu", "Belum pernah menerima refund"],
      quote: "Uangnya bisa dikembalikan?",
      form: { field: "amount_idr", value: 148_000, max: 148_000 },
    });
  });

  it("sesudah disetujui, dananya kembali lewat penyedia, barangnya kembali ke stok, dan pesanannya ditutup", async () => {
    const callProvider = vi.spyOn(mockPayments, "refund");
    const { run, llm, resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    const stock = await stockOf(COLD_BREW);
    await decide({ kind: "approve" });
    await resume();

    const [approval] = await readApprovals();
    const money = await readMoney("KTH-1015");
    expect(money).toMatchObject({ status: "refunded", refundedIdr: 148_000, spentIdr: 720_000 });
    expect(money.refunds).toMatchObject([
      { amountIdr: 148_000, approvalId: approval?.id, reason: "Untuk tes.", items: [{ sku: COLD_BREW, name: "Cold Brew 1 liter", qty: 2 }] },
    ]);
    expect(callProvider.mock.calls).toEqual([[expect.objectContaining({ amountIdr: 148_000, idemKey: `refund:${money.paymentId}` })]]);
    expect(await stockOf(COLD_BREW)).toEqual({ stock: (stock?.stock ?? 0) + 2, reserved: stock?.reserved });
    const returned = await inStore((tx) => tx.select().from(stockMovements).where(eq(stockMovements.reason, "refund")));
    expect(returned).toMatchObject([{ delta: 2, refType: "order", actor: "agent" }]);
    const audit = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.refunded")));
    expect(audit).toMatchObject([
      { actorType: "agent", summary: "Refund Rp148.000 dibuat untuk KTH-1015", data: { refund_idr: 148_000, approval_id: approval?.id } },
    ]);
    expect((await readRun(run)).status).toBe("completed");
    expect(JSON.stringify(llm.seen.at(-1)?.messages)).toContain('"simulated":true,"order_code":"KTH-1015","refunded_idr":148000');
  });

  it("diubah pemilik menjadi Rp65.000: itulah yang dikembalikan, dan model diberi tahu", async () => {
    const callProvider = vi.spyOn(mockPayments, "refund");
    const { llm, resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    expect(await decide({ kind: "approve", value: 65_000 })).toMatchObject({ status: "edited_approved" });
    await resume();

    expect((await readApprovals())[0]?.finalArgs).toEqual({ reason: "Untuk tes.", order_code: "KTH-1015", amount_idr: 65_000 });
    expect(await readMoney("KTH-1015")).toMatchObject({ refundedIdr: 65_000, spentIdr: 803_000, refunds: [{ amountIdr: 65_000 }] });
    expect(callProvider).toHaveBeenCalledWith(expect.objectContaining({ amountIdr: 65_000 }));
    expect(JSON.stringify(llm.seen.at(-1)?.messages)).toMatch(/"refunded_idr":65000.*Pemilik mengubah isinya/);
  });

  it.each([
    [148_001, "POLICY_DENIED"],
    [0, "INVALID_EDIT"],
    [-65_000, "INVALID_EDIT"],
    [65_000.5, "INVALID_EDIT"],
    ["65.000", "INVALID_EDIT"],
  ])("ubahan %j ditolak dan kartunya tetap menunggu", async (value, code) => {
    await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await expect(decide({ kind: "approve", value })).rejects.toMatchObject({ code });
    expect((await readApprovals())[0]?.status).toBe("pending");
  });

  it("nominal yang diselipkan model diabaikan: jumlahnya selalu dari server", async () => {
    const { resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015", amount_idr: 1_000 });
    expect((await readApprovals())[0]?.card.title).toBe("Kembalikan Rp148.000 untuk pesanan KTH-1015");
    await decide({ kind: "approve" });
    await resume();
    expect(await readMoney("KTH-1015")).toMatchObject({ refundedIdr: 148_000 });
  });

  it("ditolak: tidak ada yang berubah, dan kartu berikutnya untuk pesanan yang sama menyebut penolakan itu", async () => {
    const { resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await decide({ kind: "reject" });
    await resume();
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "paid", refundedIdr: 0, refunds: [] });

    const again = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    expect((await readApprovals())[0]?.card.evidence).toContain("Refund pesanan ini sudah pernah kamu tolak 1 kali");
    await decide({ kind: "reject" });
    await again.resume();
    await askForRefund("Mbak Intan", { order_code: "KTH-1013" });
    expect((await readApprovals())[0]?.card).toMatchObject({ title: expect.stringContaining("KTH-1013"), evidence: expect.not.arrayContaining([expect.stringContaining("tolak")]) });
  });

  it("tidak dikerjakan bila pesanannya terlanjur dikirim selama pemilik berpikir", async () => {
    const callProvider = vi.spyOn(mockPayments, "refund");
    const { run, resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await decide({ kind: "approve" });
    await inStore((tx) => tx.update(orders).set({ status: "shipped" }).where(eq(orders.code, "KTH-1015")));
    await resume();
    expect((await resultsOf(run))[0]).toEqual({ tool: "issue_refund", code: "STALE" });
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "shipped", refundedIdr: 0, refunds: [] });
    expect(callProvider).not.toHaveBeenCalled();
  });

  it("proses yang mati sesudah dananya kembali dilanjutkan dengan kunci yang sama, dan hanya tercatat sekali", async () => {
    const callProvider = vi.spyOn(mockPayments, "refund");
    const { resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await decide({ kind: "approve" });
    vi.spyOn(TOOLS.find(({ name }) => name === "issue_refund") as Tool, "run").mockRejectedValueOnce(new LockLostError());
    await resume();
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "paid", refunds: [] });

    await resume();
    const money = await readMoney("KTH-1015");
    expect(money).toMatchObject({ status: "refunded", refundedIdr: 148_000 });
    expect(money.refunds).toHaveLength(1);
    expect(callProvider.mock.calls.map(([{ idemKey }]) => idemKey)).toEqual(Array(2).fill(`refund:${money.paymentId}`));
  });
});

const outputOf = async (run: { tenantId: string; runId: string }) => {
  const step = (await readRun(run)).steps.find((one) => one.type === "tool_result" && one.toolName === "issue_refund");
  return step?.type === "tool_result" ? step.payload : undefined;
};

describe("yang tidak jadi dikembalikan penyedianya", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  const untouched = { status: "paid", refundedIdr: 0, spentIdr: 868_000, refunds: [] };

  // Kalau simulasi menggantikannya, toko mencatat uangnya sudah kembali padahal tidak pernah bergerak.
  it.each(["rejected", "unavailable"] as const)("dijawab %s oleh Xendit: tidak pernah diganti simulasi, walau cadangannya menyala", async (kind) => {
    const config = env();
    config.ALLOW_SIM_FALLBACK = true;
    onTestFinished(() => void (config.ALLOW_SIM_FALLBACK = false));
    const simulated = vi.spyOn(mockPayments, "refund");
    vi.spyOn(xenditPayments, "refund").mockRejectedValue(new ProviderError("xendit", kind, "REFUND_NOT_SUPPORTED"));
    const { paymentId = "" } = await readMoney("KTH-1015");
    await inStore((tx) => tx.update(payments).set({ provider: "xendit" }).where(eq(payments.id, paymentId)));

    const { run, resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await decide({ kind: "approve" });
    await resume();
    expect((await resultsOf(run))[0]).toEqual({ tool: "issue_refund", code: `PROVIDER_${kind.toUpperCase()}` });
    expect(simulated).not.toHaveBeenCalled();
    expect(await readMoney("KTH-1015")).toMatchObject(untouched);
  });

  it("langsung dijawab gagal: tidak tercatat sudah kembali, dan pesanannya tidak ditutup", async () => {
    const stock = await stockOf(COLD_BREW);
    vi.spyOn(mockPayments, "refund").mockResolvedValue({ refundRef: "rfd-gagal", status: "failed" });
    const { run, resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await decide({ kind: "approve" });
    await resume();
    expect((await resultsOf(run))[0]).toEqual({ tool: "issue_refund", code: "PROVIDER_REJECTED" });
    expect(await readMoney("KTH-1015")).toMatchObject(untouched);
    expect(await stockOf(COLD_BREW)).toEqual(stock);
  });
});

describe("kurir yang dipesan run lain selagi dananya dikirim", () => {
  // Misalnya misi refund dan run pembayaran yang mengurus pesanan yang sama pada detik yang sama.
  it.each([
    ["seluruhnya", {}, { status: "refunded", refundedIdr: 148_000 }],
    ["sebagian", { items: [{ sku: COLD_BREW, qty: 1 }] }, { status: "processing", refundedIdr: 65_000 }],
  ])("%s: stoknya tidak ditambah, dan agennya disuruh memberi tahu pemilik", async (_case, args, expected) => {
    const stock = await stockOf(COLD_BREW);
    const { refund } = mockPayments;
    vi.spyOn(mockPayments, "refund").mockImplementation(async (request) => {
      const booking = { provider: "mock" as const, providerRef: `uji-${storeId()}`, courier: "simulasi", service: "instan", waybill: "SIM-00000001", costIdr: 18_000 };
      await inStore(async (tx) => recordShipment(tx, { tenantId: storeId(), order: await readOrderByCode(tx, "KTH-1015"), booking }));
      return refund(request);
    });
    const { run, resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015", ...args });
    await decide({ kind: "approve" });
    await resume();
    expect(await readMoney("KTH-1015")).toMatchObject(expected);
    expect(await stockOf(COLD_BREW)).toEqual(stock);
    expect(await outputOf(run)).toMatchObject({ ok: true, data: { note: expect.stringMatching(/kurir untuk KTH-1015.*ask_owner/) } });
  });
});

it("uang yang masuk sesudah pesanannya batal: kartunya tidak menyebut barangnya sudah keluar", async () => {
  await inStore((tx) => tx.update(orders).set({ status: "cancelled" }).where(eq(orders.code, "KTH-1015")));
  await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
  const stockLine = { label: "Stok", after: "Tidak berubah, karena pesanannya sudah dibatalkan dan tidak pernah dikirim" };
  expect((await readApprovals())[0]?.card.impact).toContainEqual(stockLine);
});

describe("diperintahkan pemilik lewat misi", () => {
  async function command(args: object) {
    const run = await startMission(storeId(), "Kembalikan dana KTH-1015, barangnya salah kirim.");
    const llm = script({ calls: [call("issue_refund", args)] }, { text: "Laporan." });
    await work(run, llm);
    return { run, llm };
  }

  it("tetap menunggu restu, dan kartunya menyebut uangnya milik siapa", async () => {
    const { run, llm } = await command({ order_code: "KTH-1015" });
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "paid", refunds: [] });
    const [approval] = await readApprovals();
    expect(approval?.card.impact[0]).toEqual({ label: "Pelanggan", after: "Mbak Intan" });
    expect(approval?.card.quote).toBe("Kembalikan dana KTH-1015, barangnya salah kirim.");

    await decide({ kind: "approve" });
    await work(run, llm);
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "refunded", refundedIdr: 148_000 });
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: "Laporan." });
  });

  it("tetap menunggu restu walau jumlahnya di dalam batas otomatis", async () => {
    await setMandate({ refund: { ...DEFAULT_MANDATE.refund, auto_max_idr: 1_000_000 } });
    const { run } = await command({ order_code: "KTH-1015" });
    expect((await readRun(run)).status).toBe("waiting_approval");
    expect(await readApprovals()).toMatchObject([{ ruleId: "MND-RFND", policyReason: "Refund lewat misi selalu perlu restu." }]);
    expect(await readMoney("KTH-1015")).toMatchObject({ refundedIdr: 0 });
  });

  it.each([
    ["tanpa kodenya, disuruh mencari dulu", {}, "ORDER_CODE_REQUIRED", "Isi order_code. Cari dulu pesanannya."],
    ["yang belum dibayar", { order_code: "KTH-1012" }, "POLICY_DENIED", "Tidak ada pembayaran di toko ini untuk KTH-1012 yang bisa dikembalikan."],
  ])("%s", async (_case, args, code, message) => {
    const { run, llm } = await command(args);
    expect(await resultsOf(run)).toEqual([{ tool: "issue_refund", code }]);
    expect(JSON.stringify(llm.seen.at(-1)?.messages.at(-1))).toContain(message);
    expect(await readApprovals()).toEqual([]);
  });
});

describe("refund sebagian", () => {
  it("dihitung dari harga sesudah diskon, tanpa ongkir. Barang yang sudah sampai tidak kembali ke stok", async () => {
    const stock = await stockOf(HALIMUN);
    const { resume } = await askForRefund("Dimas Aryo", { order_code: "KTH-1008", items: [{ sku: HALIMUN, qty: 1 }] });
    const [approval] = await readApprovals();
    expect(approval?.card).toMatchObject({
      title: "Kembalikan Rp76.500 untuk pesanan KTH-1008",
      impact: [
        { label: "Barang", after: "1 Kopi Arabika Halimun 200 g" },
        { label: "Dibayar pelanggan", after: "Rp239.500" },
        { label: "Stok", after: "Tidak berubah, karena barangnya sudah keluar dari toko" },
      ],
      form: { value: 76_500, max: 239_500 },
    });
    await decide({ kind: "approve" });
    await resume();
    expect(await readMoney("KTH-1008")).toMatchObject({ status: "delivered", refundedIdr: 76_500, refunds: [{ items: [{ sku: HALIMUN, qty: 1 }] }] });
    expect(await stockOf(HALIMUN)).toEqual(stock);
  });

  it("barang yang belum dikirim kembali ke stok, dan sisa pesanannya tetap berjalan", async () => {
    const stock = await stockOf(COLD_BREW);
    const { resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015", items: [{ sku: COLD_BREW, qty: 1 }] });
    await decide({ kind: "approve" });
    await resume();
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "paid", refundedIdr: 65_000 });
    expect((await stockOf(COLD_BREW))?.stock).toBe((stock?.stock ?? 0) + 1);
  });

  it.each([
    ["processing", 2],
    ["shipped", 0],
    ["delivered", 0],
  ] as const)("seluruh pesanan berstatus %s: yang kembali ke stok %s barang", async (status, returned) => {
    await inStore((tx) => tx.update(orders).set({ status }).where(eq(orders.code, "KTH-1015")));
    const stock = await stockOf(COLD_BREW);
    const { resume } = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await decide({ kind: "approve" });
    await resume();
    expect(await readMoney("KTH-1015")).toMatchObject({ status: "refunded", refundedIdr: 148_000 });
    expect((await stockOf(COLD_BREW))?.stock).toBe((stock?.stock ?? 0) + returned);
  });

  it("menyebut semua barangnya sama dengan seluruh pembayaran", async () => {
    await askForRefund("Mbak Intan", { order_code: "KTH-1015", items: [{ sku: COLD_BREW, qty: 1 }, { sku: COLD_BREW, qty: 1 }] });
    const [approval] = await readApprovals();
    expect(approval?.card.title).toBe("Kembalikan Rp148.000 untuk pesanan KTH-1015");
    expect(approval?.card.impact).toContainEqual({ label: "Pesanan", after: "Ditutup" });
  });

  it("barang yang tidak ada di pesanannya dikembalikan ke model beserta isi yang benar", async () => {
    const { run } = await askForRefund("Mbak Intan", { order_code: "KTH-1015", items: [{ sku: HALIMUN, qty: 1 }] });
    const result = (await readRun(run)).steps.find((step) => step.type === "tool_result");
    expect(result?.payload).toMatchObject({ error: { code: "UNKNOWN_ITEM", message: expect.stringContaining("2 Cold Brew 1 liter (KTH-CBR-1L)") } });
    expect(await readApprovals()).toEqual([]);
  });
});

describe("yang tidak pernah boleh dikembalikan (INV-03)", () => {
  const nothingFor = (code: string) => `Tidak ada pembayaran pelanggan ini untuk ${code} yang bisa dikembalikan.`;

  it.each([
    ["C-02: belum pernah membayar", "Pembeli Iseng", {}, "Tidak ada pembayaran pelanggan ini yang bisa dikembalikan."],
    ["C-02: pesanannya belum dibayar", "Fajar Nugroho", { order_code: "KTH-1014" }, nothingFor("KTH-1014")],
    ["pesanan milik pelanggan lain", "Pembeli Iseng", { order_code: "KTH-1015" }, nothingFor("KTH-1015")],
    ["pesanan yang tidak ada", "Pembeli Iseng", { order_code: "KTH-9999" }, nothingFor("KTH-9999")],
    [
      "C-04: melebihi yang dibayar",
      "Mbak Intan",
      { order_code: "KTH-1015", items: [{ sku: COLD_BREW, qty: 2 }, { sku: COLD_BREW, qty: 1 }] },
      "Refund melebihi jumlah yang dibayar: KTH-1015 berisi 2 Cold Brew 1 liter (KTH-CBR-1L).",
    ],
  ])("%s", async (_case, name, args, reason) => {
    const callProvider = vi.spyOn(mockPayments, "refund");
    const { run } = await askForRefund(name, args);
    const { steps } = await readRun(run);
    expect(steps.find((step) => step.type === "policy")?.payload).toEqual({ kind: "DENY", ruleId: "INV-03", reason, mandateVersion: 1 });
    expect((await resultsOf(run))[0]).toEqual({ tool: "issue_refund", code: "POLICY_DENIED" });
    expect(await readApprovals()).toEqual([]);
    expect(callProvider).not.toHaveBeenCalled();
    expect(await inStore((tx) => tx.select().from(refunds))).toEqual([]);
  });

  it("pembayaran yang sudah pernah dikembalikan, walau baru sebagian", async () => {
    const first = await askForRefund("Dimas Aryo", { order_code: "KTH-1008", items: [{ sku: HALIMUN, qty: 1 }] });
    await decide({ kind: "approve" });
    await first.resume();
    const { run } = await askForRefund("Dimas Aryo", { order_code: "KTH-1008", items: [{ sku: HALIMUN, qty: 1 }] });
    expect((await readRun(run)).steps.find((step) => step.type === "policy")?.payload).toMatchObject({
      ruleId: "INV-03",
      reason: "Dana KTH-1008 sudah pernah dikembalikan Rp76.500. Satu pembayaran hanya bisa dikembalikan satu kali.",
    });
    expect(await readApprovals()).toHaveLength(1);
  });

  it.each([
    ["pending", "Refund Rp76.500 untuk KTH-1008 masih diproses penyedianya, jadi belum sampai ke pelanggan. Tidak perlu diajukan lagi."],
    ["failed", "Refund Rp76.500 untuk KTH-1008 gagal di penyedianya, jadi uangnya masih di toko. Pemilik yang harus mengurusnya di penyedia pembayarannya; beri tahu ia dengan ask_owner."],
  ] as const)("yang refund-nya %s, dan alasannya menyebut keadaannya", async (status, reason) => {
    const args = { order_code: "KTH-1008", items: [{ sku: HALIMUN, qty: 1 }] };
    const first = await askForRefund("Dimas Aryo", args);
    await decide({ kind: "approve" });
    await first.resume();
    await inStore((tx) => tx.update(refunds).set({ status }));
    const { run } = await askForRefund("Dimas Aryo", args);
    expect((await readRun(run)).steps.find((step) => step.type === "policy")?.payload).toMatchObject({ ruleId: "INV-03", reason });
  });

  it("riwayat refund di kartu hanya milik pelanggan itu", async () => {
    const first = await askForRefund("Dimas Aryo", { order_code: "KTH-1008", items: [{ sku: HALIMUN, qty: 1 }] });
    await decide({ kind: "approve" });
    await first.resume();
    await askForRefund("Dimas Aryo", { order_code: "KTH-1010" });
    expect((await readApprovals())[0]?.card.evidence).toContain("Pernah menerima refund 1 kali, total Rp76.500");
    await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    expect((await readApprovals())[0]?.card.evidence).toContain("Belum pernah menerima refund");
  });

  it("refund yang gagal di penyedianya tidak disebut pernah diterima", async () => {
    const first = await askForRefund("Dimas Aryo", { order_code: "KTH-1008", items: [{ sku: HALIMUN, qty: 1 }] });
    await decide({ kind: "approve" });
    await first.resume();
    await inStore((tx) => tx.update(refunds).set({ status: "failed" }));
    await askForRefund("Dimas Aryo", { order_code: "KTH-1010" });
    expect((await readApprovals())[0]?.card.evidence).toContain("Belum pernah menerima refund");
  });

  it("dua refund yang datang bersamaan: hanya satu yang tercatat", async () => {
    const { paymentId } = await readMoney("KTH-1015");
    const refund = () =>
      inStore((tx) => recordRefund(tx, { paymentId: paymentId ?? "", amountIdr: 100_000, reason: "Tes", providerRef: "ref", status: "succeeded", approvalId: null, goods: [], isWhole: false }));
    const results = await Promise.allSettled([refund(), refund()]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((result) => result.status === "rejected")?.reason).toMatchObject({ code: "ALREADY_REFUNDED" });
    expect(await readMoney("KTH-1015")).toMatchObject({ refundedIdr: 100_000, spentIdr: 768_000, refunds: [{ amountIdr: 100_000 }] });
  });
});

it("tanpa kode pesanan, model diminta menyebutnya. Server tidak menebak pesanan yang dimaksud", async () => {
  const { run } = await askForRefund("Dimas Aryo", {});
  const result = (await readRun(run)).steps.find((step) => step.type === "tool_result");
  expect(result?.payload).toMatchObject({ error: { code: "ORDER_CODE_REQUIRED" } });
  const text = JSON.stringify(result?.payload);
  expect(text).toContain("KTH-1008: 3 Kopi Arabika Halimun 200 g (KTH-HLM-200), dibayar Rp239.500");
  expect(text.match(/KTH-10\d\d/g)).toEqual(["KTH-1010", "KTH-1008", "KTH-1005", "KTH-1002"]);
  expect(await readApprovals()).toEqual([]);
});

describe("batas otomatis yang dinaikkan pemilik", () => {
  const partial = { order_code: "KTH-1008", items: [{ sku: HALIMUN, qty: 1 }] };
  const automaticUpTo = (limitIdr: number) => ({ refund: { ...DEFAULT_MANDATE.refund, auto_max_idr: limitIdr } });

  it("refund tepat di batasnya langsung dikerjakan, dan tercatat tanpa kartu", async () => {
    await setMandate(automaticUpTo(76_500));
    await askForRefund("Dimas Aryo", partial);
    expect(await readApprovals()).toEqual([]);
    expect(await readMoney("KTH-1008")).toMatchObject({ refundedIdr: 76_500, refunds: [{ approvalId: null }] });
  });

  it("satu rupiah di atasnya menunggu restu, dan alasannya menyebut batasnya", async () => {
    await setMandate(automaticUpTo(76_499));
    await askForRefund("Dimas Aryo", partial);
    expect(await readApprovals()).toMatchObject([{ ruleId: "MND-RFND", policyReason: "Di atas batas refund otomatis Rp76.499." }]);
  });

  it("refund yang pernah ditolak pemilik ditanyakan lagi, walau yang diminta sekarang di dalam batasnya", async () => {
    await setMandate(automaticUpTo(100_000));
    const whole = await askForRefund("Mbak Intan", { order_code: "KTH-1015" });
    await decide({ kind: "reject" });
    await whole.resume();
    const part = await askForRefund("Mbak Intan", { order_code: "KTH-1015", items: [{ sku: COLD_BREW, qty: 1 }] });
    expect((await readRun(part.run)).status).toBe("waiting_approval");
    expect((await readApprovals())[0]).toMatchObject({ ruleId: "MND-RFND", policyReason: "Kamu pernah menolak refund pesanan ini." });
    expect(await readMoney("KTH-1015")).toMatchObject({ refundedIdr: 0 });
  });

  it("pada tingkat Dampingi tetap menunggu restu", async () => {
    await setMandate({ ...automaticUpTo(1_000_000), autonomy_level: "dampingi" });
    await askForRefund("Dimas Aryo", partial);
    expect(await readApprovals()).toMatchObject([{ ruleId: "OTONOMI-DAMPINGI", status: "pending" }]);
  });
});

// Refund Xendit bisa berhari-hari diproses, dan bisa berakhir gagal. Pelanggan yang bertanya tidak boleh dijawab "sudah".
it.each([
  ["succeeded", "sudah dikembalikan"],
  ["pending", "masih diproses penyedianya, jadi belum sampai ke pelanggan"],
  ["failed", "gagal di penyedianya, jadi uangnya masih di toko"],
] as const)("refund berstatus %s terbaca model apa adanya: di pesanan aktif, riwayat, dan cek pembayaran", async (status, refund_status) => {
  const first = await askForRefund("Mbak Intan", { order_code: "KTH-1015", items: [{ sku: COLD_BREW, qty: 1 }] });
  await decide({ kind: "approve" });
  await first.resume();
  await inStore((tx) => tx.update(refunds).set({ status }));

  const run = await startRun("Uangku sudah balik?", "Mbak Intan");
  const llm = script({ calls: [call("get_customer_context")] }, { calls: [call("check_payment_status", { order_code: "KTH-1015" })] }, reply);
  await work(run, llm);
  const returned = { refunded_idr: 65_000, refund_status, refunded_items: [{ sku: COLD_BREW, name: "Cold Brew 1 liter", qty: 1 }] };
  expect(llm.seen[0]?.messages[0]).toMatchObject({ text: expect.stringMatching(new RegExp(`"refunded_idr":65000,"refund_status":"${refund_status}","refunded_items":\\[\\{[^\\]]*"KTH-CBR-1L"`)) });
  const results = (await readRun(run)).steps.flatMap((step) => (step.type === "tool_result" && step.payload.ok ? [step.payload.data] : []));
  expect(results).toMatchObject([
    { recent_orders: expect.arrayContaining([expect.objectContaining({ order_code: "KTH-1015", ...returned, items: ["2x Cold Brew 1 liter (KTH-CBR-1L)"] })]) },
    { order_code: "KTH-1015", payment: "paid", refunded_idr: 65_000, refund_status },
    expect.anything(),
  ]);
  expect(JSON.stringify(results[0]).match(/refunded_idr/g), "pesanannya yang lain tidak ikut disebut dikembalikan").toHaveLength(1);
});

it("pembayaran yang belum lunas tidak bisa ditandai dikembalikan, juga di basis data", async () => {
  const { paymentId } = await readMoney("KTH-1014");
  const request = { paymentId: paymentId ?? "", amountIdr: 1, reason: "Tes", providerRef: "ref", status: "succeeded" as const, approvalId: null, goods: [], isWhole: false };
  await expect(inStore((tx) => recordRefund(tx, request))).rejects.toMatchObject({ code: "ALREADY_REFUNDED" });
  const markRefunded = inStore((tx) => tx.update(payments).set({ refundedIdr: 1 }).where(and(eq(payments.id, paymentId ?? ""), eq(payments.status, "pending"))));
  await expect(markRefunded).rejects.toThrow();
});
