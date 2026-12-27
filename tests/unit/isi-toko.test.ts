import { expect, it } from "vitest";
import { StoreLists } from "@/ui/stage/store-lists";
import { markupOf, textOf } from "./stage-view";

// orderCount hanya menghitung pesanan yang ditagih dan tidak batal. Pelanggan yang baru punya draf sudah pernah memesan.
it("pelanggan tanpa pesanan yang jadi tidak disebut belum pernah memesan", () => {
  const customers = [
    { id: "sari", name: "Sari Wulandari", orderCount: 0, totalSpentIdr: 0 },
    { id: "dimas", name: "Dimas Aryo", orderCount: 3, totalSpentIdr: 500_000 },
  ];
  const text = textOf(markupOf(StoreLists, { orders: [], products: [], customers }));
  expect(text).toMatch(/Sari Wulandari Belum ada pesanan yang jadi .*Dimas Aryo 3 pesanan/);
  expect(text).not.toMatch(/Rp0\b/);
});

it("barang di rak menyebut yang masih bisa dijual, dan yang habis disebut habis", () => {
  const product = { sku: "KRP", name: "Keripik Talas 150 g", priceIdr: 22_000, stock: 12, reserved: 0 };
  const shelf = (change: Partial<typeof product>) => textOf(markupOf(StoreLists, { orders: [], products: [{ ...product, ...change }], customers: [] }));
  expect(shelf({})).toContain("Keripik Talas 150 g Rp22.000 Tersedia 12 ");
  expect(shelf({ reserved: 5 })).toContain("Tersedia 7, dipesan 5");
  expect(shelf({ stock: 0 })).toContain("Stok habis");
});
