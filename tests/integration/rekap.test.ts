import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { customers, orders } from "@/db/schema";
import { dayRange, describeRange, readSales, salesToCsv } from "@/domain/store/sales";
import { readToday } from "@/domain/store/today";
import { freshStore } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore } = freshStore();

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
