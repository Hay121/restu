import { describe, expect, it } from "vitest";
import { calculateTotals, formatRupiah } from "@/lib/money";

it.each([
  [0, "Rp0"],
  [85_000, "Rp85.000"],
  [1_250_000, "Rp1.250.000"],
  [-5_000, "-Rp5.000"],
])("menulis %i sebagai %s", (amount, text) => {
  expect(formatRupiah(amount)).toBe(text);
});

describe("hitungan total pesanan", () => {
  it("menjumlahkan harga kali jumlah, lalu menambah ongkir", () => {
    const items = [
      { unitPriceIdr: 85_000, qty: 2 },
      { unitPriceIdr: 22_000, qty: 1 },
    ];
    expect(calculateTotals({ items, discountPct: 0, shippingCostIdr: 12_000 })).toEqual({
      subtotalIdr: 192_000,
      discountIdr: 0,
      totalIdr: 204_000,
    });
  });

  it("cocok dengan contoh PRD: Halimun 5 bungkus, diskon 15%", () => {
    const totals = calculateTotals({ items: [{ unitPriceIdr: 85_000, qty: 5 }], discountPct: 15, shippingCostIdr: 0 });
    expect(totals).toEqual({ subtotalIdr: 425_000, discountIdr: 63_750, totalIdr: 361_250 });
  });

  it("memotong harga barang saja, bukan ongkir", () => {
    const totals = calculateTotals({ items: [{ unitPriceIdr: 50_000, qty: 1 }], discountPct: 100, shippingCostIdr: 10_000 });
    expect(totals.totalIdr).toBe(10_000);
  });

  it("selalu menghasilkan rupiah bulat", () => {
    const totals = calculateTotals({ items: [{ unitPriceIdr: 12_345, qty: 1 }], discountPct: 10, shippingCostIdr: 0 });
    expect(totals).toEqual({ subtotalIdr: 12_345, discountIdr: 1_235, totalIdr: 11_110 });
  });
});
