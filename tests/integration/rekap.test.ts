import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { queueEvent } from "@/agent/runtime/events";
import { startMission } from "@/agent/runtime/missions";
import { auditLog, customers, files, orders, payments, refunds } from "@/db/schema";
import { dayRange, describeRange, readSales, salesToCsv } from "@/domain/store/sales";
import { readToday } from "@/domain/store/today";
import { call, freshStore, readOrderByCode, script, work } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, readRun, readApprovals, setMandate, decide, tryToStart } = freshStore();

// Pukul 10.00 WIB. Semua pembayaran di toko contoh dianggap lebih lama, lalu tiga di antaranya dipindahkan ke sekitar
// tengah malam WIB, saat tanggal di UTC masih kemarin.
const NOW = new Date("2026-06-10T03:00:00Z");
const TODAY = { from: "2026-06-10", to: "2026-06-10" };
const payAt = (code: string, time: string) =>
  owner`update payments set paid_at = ${time} where tenant_id = ${storeId()} and order_id = (select id from orders where tenant_id = ${storeId()} and code = ${code})`;
const sales = (range = TODAY) => inStore((tx) => readSales(tx, range));

beforeEach(async () => {
  await owner`update payments set paid_at = '2026-06-01T00:00:00Z' where tenant_id = ${storeId()} and paid_at is not null`;
  await payAt("KTH-1010", "2026-06-09T16:30:00Z"); // 23.30 WIB kemarin. Dimas: 2 x 85.000 + 189.000 + ongkir 10.000 = 369.000.
  await payAt("KTH-1015", "2026-06-09T17:30:00Z"); // 00.30 WIB. Mbak Intan: 2 x 65.000 + ongkir 18.000 = 148.000.
  await payAt("KTH-1008", "2026-06-10T02:12:05Z"); // 09.12 WIB. Dimas: 3 x 85.000 - 25.500 + ongkir 10.000 = 239.500.
  await owner`update payments set refunded_idr = 65000 where tenant_id = ${storeId()} and amount_idr = 148000`; // Satu Cold Brew kembali.
});

describe("angka penjualan", () => {
  it("menurut hari dibayarnya di WIB: omzet termasuk ongkir, dikurangi yang sudah dikembalikan", async () => {
    expect(await sales()).toMatchObject({
      rows: [{ code: "KTH-1015" }, { code: "KTH-1008" }],
      total: { subtotalIdr: 385_000, discountIdr: 25_500, shippingCostIdr: 28_000, paidIdr: 387_500, refundedIdr: 65_000, incomeIdr: 322_500 },
      bestSellers: [{ name: "Kopi Arabika Halimun 200 g", qty: 3 }, { name: "Cold Brew 1 liter", qty: 2 }],
    });
  });

  it("omzetnya selalu sama dengan yang tertulis di Beranda", async () => {
    expect((await sales()).total.incomeIdr).toBe((await inStore((tx) => readToday(tx, NOW))).incomeIdr);
  });

  it("beberapa hari sekaligus: hari pertama dan terakhirnya ikut dihitung", async () => {
    const { rows, total, bestSellers } = await sales({ from: "2026-06-09", to: "2026-06-10" });
    expect(rows.map(({ code }) => code)).toEqual(["KTH-1010", "KTH-1015", "KTH-1008"]);
    expect(total).toMatchObject({ paidIdr: 756_500, incomeIdr: 691_500 });
    expect(bestSellers[0]).toEqual({ name: "Kopi Arabika Halimun 200 g", qty: 5 });
  });

  it("barang yang pesanannya batal atau dananya kembali tidak dihitung laris, tetapi uangnya tetap tercatat", async () => {
    await inStore((tx) => tx.update(orders).set({ status: "refunded" }).where(eq(orders.code, "KTH-1008")));
    const { rows, bestSellers, total } = await sales();
    expect(rows).toHaveLength(2);
    expect(bestSellers).toEqual([{ name: "Cold Brew 1 liter", qty: 2 }]);
    expect(total.paidIdr).toBe(387_500);
  });

  it("barang yang dananya kembali sebagian hanya dihitung sisanya", async () => {
    await inStore(async (tx) => {
      const [bill] = await tx.select({ id: payments.id }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1015"));
      await tx.insert(refunds).values({ tenantId: storeId(), paymentId: bill?.id ?? "", reason: "Tes", providerRef: "tes", amountIdr: 65_000, items: [{ sku: "KTH-CBR-1L", name: "Cold Brew 1 liter", qty: 1 }] });
    });
    expect((await sales()).bestSellers).toContainEqual({ name: "Cold Brew 1 liter", qty: 1 });
  });

  it("hari tanpa pembayaran: semuanya nol, bukan galat", async () => {
    expect(await sales({ from: "2026-05-01", to: "2026-05-01" })).toMatchObject({ rows: [], bestSellers: [], total: { paidIdr: 0, incomeIdr: 0 } });
  });
});

describe("rentang harinya", () => {
  it.each([
    ["tanpa tanggal berarti hari ini", undefined, undefined, "2026-06-10", "2026-06-10"],
    ["awalnya saja berarti sampai hari ini", "2026-06-03", undefined, "2026-06-03", "2026-06-10"],
    ["akhirnya saja berarti satu hari itu", undefined, "2026-06-03", "2026-06-03", "2026-06-03"],
    ["paling lama 31 hari", "2026-05-11", "2026-06-10", "2026-05-11", "2026-06-10"],
  ])("%s", (_, from, to, first, last) => {
    expect(dayRange(from, to, NOW)).toEqual({ from: first, to: last });
  });

  // 17.30 UTC sudah pukul 00.30 WIB keesokan harinya.
  it("hari ini menurut WIB, bukan UTC", () => {
    expect(dayRange(undefined, undefined, new Date("2026-06-09T17:30:00Z")).to).toBe("2026-06-10");
  });

  it.each([
    ["terbalik", "2026-06-05", "2026-06-04"],
    ["lebih dari 31 hari", "2026-05-10", "2026-06-10"],
    ["belum terjadi", "2026-06-10", "2026-06-11"],
    ["tanggal yang tidak ada", "2026-02-30", "2026-03-01"],
    ["bukan tanggal", "2026-06-xx", undefined],
  ])("%s ditolak", (_, from, to) => {
    expect(() => dayRange(from, to, NOW)).toThrow("2026-06-10");
  });

  it("ditulis seperti orang menyebut tanggal", () => {
    expect(describeRange(TODAY)).toBe("10 Jun 2026");
    expect(describeRange({ from: "2026-06-09", to: "2026-06-10" })).toBe("9 Jun 2026 sampai 10 Jun 2026");
  });
});

describe("berkas CSV", () => {
  const linesOf = (csv: string) => csv.replace(/^\uFEFF/, "").trimEnd().split("\r\n").map((line) => line.slice(1, -1).split('","'));

  it("satu baris untuk satu pesanan, lalu jumlahnya, dengan angka yang bisa dijumlahkan", async () => {
    expect(linesOf(salesToCsv(await sales()))).toEqual([
      ["Pesanan", "Pelanggan", "Dibayar (WIB)", "Barang", "Subtotal", "Diskon", "Ongkir", "Total dibayar", "Dikembalikan", "Omzet"],
      ["KTH-1015", "Mbak Intan", "2026-06-10 00:30:00", "2 Cold Brew 1 liter", "130000", "0", "18000", "148000", "65000", "83000"],
      ["KTH-1008", "Dimas Aryo", "2026-06-10 09:12:05", "3 Kopi Arabika Halimun 200 g", "255000", "25500", "10000", "239500", "0", "239500"],
      ["Jumlah", "2 pesanan", "", "", "385000", "25500", "28000", "387500", "65000", "322500"],
    ]);
  });

  it("nama pelanggan yang berbentuk rumus tidak dijalankan aplikasi lembar kerja", async () => {
    await inStore((tx) => tx.update(customers).set({ displayName: '=HYPERLINK("http://jahat.example")' }).where(eq(customers.displayName, "Mbak Intan")));
    expect(salesToCsv(await sales())).toContain(`"'=HYPERLINK(""http://jahat.example"")"`);
  });

  it("hari tanpa penjualan tetap punya berkas yang jujur", async () => {
    const lines = linesOf(salesToCsv(await sales({ from: "2026-05-01", to: "2026-05-01" })));
    expect(lines).toHaveLength(2);
    expect(lines[1]).toEqual(["Jumlah", "0 pesanan", "", "", "0", "0", "0", "0", "0", "0"]);
  });
});

describe("agen merekap penjualan", () => {
  const outputsOf = async (run: Parameters<typeof readRun>[0]) =>
    (await readRun(run)).steps.flatMap((step) => (step.type === "tool_result" ? [step.payload.ok ? step.payload.data : step.payload.error] : []));
  async function mission(...calls: ReturnType<typeof call>[]) {
    const run = await startMission(storeId(), "Rekap penjualannya.");
    await work(run, script(...calls.map((one) => ({ calls: [one] })), { text: "Laporan." }));
    return run;
  }
  const reports = () => inStore((tx) => tx.select().from(files).where(eq(files.kind, "report")));
  const DAYS = { from_date: "2026-06-09", to_date: "2026-06-10" };

  it("ringkasannya dihitung server dari catatan toko", async () => {
    expect(await outputsOf(await mission(call("get_sales_summary", DAYS)))).toEqual([
      {
        ...DAYS,
        paid_orders: 3,
        income_idr: 691_500,
        received_idr: 756_500,
        refunded_idr: 65_000,
        discount_idr: 25_500,
        shipping_idr: 38_000,
        best_sellers: [{ name: "Kopi Arabika Halimun 200 g", qty: 5 }, { name: "Cold Brew 1 liter", qty: 2 }, { name: "Set seduh manual pemula", qty: 1 }],
      },
    ]);
  });

  it("berkasnya berisi angka yang sama, tersimpan sebagai milik misi itu, dan dicatat", async () => {
    const run = await mission(call("create_document", { kind: "sales_report", ...DAYS }));
    expect(await outputsOf(run)).toEqual([{ file_name: "rekap-penjualan-2026-06-09-sampai-2026-06-10.csv", ...DAYS, paid_orders: 3, income_idr: 691_500 }]);
    const [file, ...others] = await reports();
    expect(others).toEqual([]);
    expect(file).toMatchObject({ name: "rekap-penjualan-2026-06-09-sampai-2026-06-10.csv", mime: "text/csv; charset=utf-8", runId: run.runId, orderId: null });
    expect(file?.content.toString("utf8")).toBe(salesToCsv(await sales({ from: "2026-06-09", to: "2026-06-10" })));
    expect(await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "report.created")))).toMatchObject([
      { actorType: "agent", actorId: run.runId, entityType: "run", entityId: run.runId, summary: "Rekap penjualan 9 Jun 2026 sampai 10 Jun 2026 dibuat" },
    ]);
  });

  it("tanpa tanggal: rekap hari ini, dengan tanggalnya di nama berkas", async () => {
    const run = await mission(call("create_document", { kind: "sales_report" }));
    const { startedAt } = await readRun(run);
    const today = dayRange(undefined, undefined, startedAt ?? NOW).to;
    expect(await outputsOf(run)).toMatchObject([{ file_name: `rekap-penjualan-${today}.csv`, from_date: today, to_date: today }]);
  });

  it("rentang yang salah ditolak dengan sebabnya, tanpa berkas", async () => {
    const [problem] = await outputsOf(await mission(call("create_document", { kind: "sales_report", from_date: "2026-06-10", to_date: "2026-06-09" })));
    expect(problem).toMatchObject({ code: "BAD_RANGE" });
    expect(await reports()).toEqual([]);
  });

  it("kuitansi tanpa kode pesanan ditolak, bukan ditebak", async () => {
    expect(await outputsOf(await mission(call("create_document", { kind: "receipt" })))).toMatchObject([{ code: "NO_ORDER_CODE" }]);
  });

  it("run yang mengurus satu pesanan tidak bisa membuat rekap seluruh toko (INV-06)", async () => {
    const run = await tryToStart(await inStore(async (tx) => queueEvent(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, "KTH-1015")).id, trigger: "payment_event" })));
    if (!run) throw new Error("Run peristiwa tidak dibuat.");
    await work(run, script({ calls: [call("create_document", { kind: "sales_report" }), call("get_sales_summary")] }));
    expect(await outputsOf(run)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "OWNER_ONLY" }), expect.objectContaining({ code: "POLICY_DENIED" })]));
    expect(await reports()).toEqual([]);
  });

  // Angkanya boleh berubah selama kartunya menunggu. Yang disetujui pemilik adalah rentang harinya.
  it("di tingkat Dampingi pemilik ditanya dulu, dan pembayaran yang masuk sesudahnya tetap ikut", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const ask = call("create_document", { kind: "sales_report", from_date: "2026-06-10", to_date: "2026-06-10" });
    const run = await mission(ask);
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", card: { title: "Buat rekap penjualan 10 Jun 2026", evidence: ["Saat ini 2 pesanan, omzet Rp322.500"] } });
    expect(await reports()).toEqual([]);
    await payAt("KTH-1010", "2026-06-10T02:30:00Z");
    await decide({ kind: "approve" });
    await work(run, script({ text: "Laporan." }));
    expect(await outputsOf(run)).toMatchObject([{ paid_orders: 3, income_idr: 691_500 }]);
  });
});
