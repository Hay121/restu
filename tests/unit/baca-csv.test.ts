import { expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { readCsv } from "@/lib/read-csv";

const cellsOf = (text: string) => readCsv(text)?.map(({ cells }) => cells);

it.each([
  ["koma", "sku,nama,stok\nA-1,Kopi,10"],
  ["titik koma, seperti Excel berbahasa Indonesia", "sku;nama;stok\nA-1;Kopi;10"],
  ["tab", "sku\tnama\tstok\nA-1\tKopi\t10"],
  ["baris Windows, dengan baris kosong di akhir", "sku,nama,stok\r\nA-1,Kopi,10\r\n"],
  ["baris Mac lama", "sku,nama,stok\rA-1,Kopi,10\r"],
  ["BOM di depannya", "\uFEFFsku,nama,stok\nA-1,Kopi,10"],
  ["semua selnya dipetik", '"sku","nama","stok"\n"A-1","Kopi","10"'],
])("membaca berkas dengan %s", (_case, text) => {
  expect(cellsOf(text)).toEqual([["sku", "nama", "stok"], ["A-1", "Kopi", "10"]]);
});

it.each([
  ["pemisah di dalam petik", 'sku;nama\nA-1;"Kopi; giling, halus"', "Kopi; giling, halus"],
  ["petik ganda di dalam petik", 'sku,nama\nA-1,"Kopi ""Halimun"""', 'Kopi "Halimun"'],
  ["baris baru di dalam petik", 'sku,nama\nA-1,"Kopi\r\nHalimun"', "Kopi\nHalimun"],
  ["petik di tengah sel yang tidak dipetik", 'sku,nama\nA-1,Gelas 12" besar', 'Gelas 12" besar'],
  ["sel kosong yang dipetik", 'sku,nama\nA-1,""', ""],
])("%s tetap satu sel", (_case, text, name) => {
  expect(cellsOf(text)).toEqual([["sku", "nama"], ["A-1", name]]);
});

it("nomor barisnya sama dengan di lembar kerja, termasuk baris kosong dan sel yang bertumpuk", () => {
  expect(readCsv('sku,nama\n\n , \nA-1,"dua\nbaris"\nA-2,Kopi')).toEqual([
    { line: 1, cells: ["sku", "nama"] },
    { line: 4, cells: ["A-1", "dua\nbaris"] },
    { line: 5, cells: ["A-2", "Kopi"] },
  ]);
});

it("petik yang tidak ditutup menelan baris sesudahnya, jadi berkasnya ditolak", () => {
  expect(readCsv('sku,nama\nA-1,"Kopi\nA-2,Teh')).toBeNull();
});

it("membaca lagi berkas buatan kita sendiri", () => {
  const rows = [["sku", "nama", "stok"], ["A-1", 'Kopi "Halimun", 200 g\nbiji', 24], ["", "", ""], ["A-2", "Teh", 0]];
  expect(cellsOf(toCsv(rows))).toEqual([["sku", "nama", "stok"], ["A-1", 'Kopi "Halimun", 200 g\nbiji', "24"], ["A-2", "Teh", "0"]]);
});

it.each(["", "\uFEFF", "\n\n", " ; ; "])("berkas tanpa isi tidak punya baris: %j", (text) => {
  expect(readCsv(text)).toEqual([]);
});
