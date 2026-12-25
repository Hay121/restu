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
});
