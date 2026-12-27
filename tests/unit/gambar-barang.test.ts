import { describe, expect, it } from "vitest";
import { PRODUCTS } from "@/db/seed/data";
import { kindOf, ProductArt } from "@/ui/art/product-art";
import { GoodsRow, pickItems, readGoods } from "@/ui/console/goods";
import { markupOf } from "./stage-view";

it("tiap barang di toko contoh punya gambarnya sendiri", () => {
  const kinds = PRODUCTS.map(({ name }) => kindOf(name));
  expect(new Set(kinds).size).toBe(PRODUCTS.length);
  expect(kinds).not.toContain("paket");
});

it("barang yang belum dikenal tetap punya gambar, yaitu kardus paket", () => {
  expect(kindOf("Payung lipat")).toBe("paket");
  expect(markupOf(ProductArt, { name: "Payung lipat", className: "size-11" })).toContain("<path");
});

it("gambarnya hiasan: nama barangnya selalu ditulis di sebelahnya, jadi pembaca layar melewatinya", () => {
  expect(markupOf(ProductArt, { name: "Tumbler 350 ml", className: "size-11" })).toMatch(/^<svg[^>]*aria-hidden="true"/);
});

describe("barang yang berjajar", () => {
  it("dibaca dari tulisan isi pesanan, juga bila namanya memuat koma", () => {
    expect(readGoods("2 Kopi Halimun 200 g, 1 Teh, daun utuh, 12 Keripik Talas")).toEqual([
      { qty: 2, name: "Kopi Halimun 200 g" },
      { qty: 1, name: "Teh, daun utuh" },
      { qty: 12, name: "Keripik Talas" },
    ]);
    expect(readGoods("")).toEqual([]);
  });

  it("tiap jenis tampil dulu, lalu sisa tempatnya diisi menurut banyaknya", () => {
    expect(pickItems([{ name: "A", qty: 5 }, { name: "B", qty: 1 }], 4)).toEqual(["A", "A", "A", "B"]);
    expect(pickItems([{ name: "A", qty: 2 }, { name: "B", qty: 9 }], 5)).toEqual(["A", "A", "B", "B", "B"]);
    expect(pickItems([{ name: "A", qty: 1 }], 4)).toEqual(["A"]);
    expect(pickItems(["A", "B", "C", "D"].map((name) => ({ name, qty: 3 })), 3)).toEqual(["A", "B", "C"]);
  });

  it("hiasan: banyaknya ditulis di dekatnya, jadi pembaca layar melewatinya", () => {
    const html = markupOf(GoodsRow, { goods: [{ name: "Tumbler 350 ml", qty: 2 }], most: 3, className: "text-xl" });
    expect(html).toMatch(/^<span aria-hidden="true"/);
    expect(html.match(/<svg/g)).toHaveLength(2);
  });
});
