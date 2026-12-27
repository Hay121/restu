import { expect, it } from "vitest";
import { keepUnits, Unbroken } from "@/ui/unbroken";
import { markupOf } from "./stage-view";

const shown = (text: string) => keepUnits(text).replaceAll("\u00a0", "_");

it.each([
  ["Kopi Arabika Halimun 200 g, 5 bungkus", "Kopi Arabika Halimun 200_g, 5_bungkus"],
  ["Direkam 25 Des 2026, 15.37 WIB.", "Direkam 25_Des_2026, 15.37_WIB."],
  ["Pesanan 2026 dan 14 Halimun", "Pesanan 2026_dan 14_Halimun"],
  ["Tidak ada angka di sini", "Tidak ada angka di sini"],
])("takaran, jam, dan tanggal tetap sebaris: %s", (text, expected) => {
  expect(shown(text)).toBe(expected);
});

it("kode pesanan tidak terpatah di tanda hubungnya, dan hurufnya tidak diganti", () => {
  expect(markupOf(Unbroken, { text: "Kurir dipesan untuk KTH-1016, ongkir Rp12.000" })).toContain('<span class="whitespace-nowrap">KTH-1016</span>');
});
