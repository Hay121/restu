import { expect, it } from "vitest";
import { PRODUCTS } from "@/db/seed/data";
import { kindOf, ProductArt } from "@/ui/art/product-art";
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
