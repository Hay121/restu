import { expect, it } from "vitest";
import type { CatalogItem } from "@/domain/catalog/list";
import { CatalogList } from "@/ui/console/catalog-list";
import { markupOf, textOf } from "./stage-view";

const product = (change: Partial<CatalogItem>): CatalogItem => ({
  sku: "KTH-HLM", name: "Kopi Halimun", priceIdr: 85_000, available: 23, reserved: 0, lowStockThreshold: 5, level: "enough", limits: null, ...change,
});
const show = (...products: CatalogItem[]) => textOf(markupOf(CatalogList, { products }));

it("menyebut harga, yang tersedia, dan yang dipesan", () => {
  expect(show(product({ reserved: 1 }))).toMatch(/Kopi Halimun .*Rp85\.000/);
  expect(show(product({ reserved: 1 }))).toMatch(/23 tersedia 1 dipesan/);
  expect(show(product({}))).not.toContain("dipesan");
});

it("yang perlu diisi ulang tampil lebih dulu: yang habis, lalu yang paling sedikit", () => {
  const shown = show(
    product({ sku: "A", name: "Aman" }),
    product({ sku: "B", name: "Sisa empat", available: 4, level: "low" }),
    product({ sku: "C", name: "Sisa satu", available: 1, level: "low" }),
    product({ sku: "D", name: "Kosong", available: 0, level: "out" }),
  );
  expect(shown).toMatch(/Perlu diisi ulang .*Kosong .*Habis .*Sisa satu .*Stok menipis, kurang dari 5 .*Sisa empat .*Stok cukup .*Aman/);
});

it("tidak menulis judul untuk kelompok yang kosong", () => {
  expect(show(product({}))).not.toContain("Perlu diisi ulang");
  expect(show(product({ available: 0, level: "out" }))).not.toContain("Stok cukup");
});

it("menyebut batas kirimnya di barangnya", () => {
  expect(show(product({ limits: "Cold Brew hanya bisa dikirim dengan layanan instan." }))).toContain("Cold Brew hanya bisa dikirim dengan layanan instan.");
});
