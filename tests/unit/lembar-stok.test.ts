import { describe, expect, it } from "vitest";
import { readStockSheet } from "@/domain/catalog/stock-sheet";
import { BusinessError } from "@/domain/errors";

const read = (text: string) => readStockSheet(Buffer.from(text));

it.each([
  ["urutan kolom lain dan kolom tambahan", "nama,stok,sku,harga\nKopi,10,A-1,65000"],
  ["huruf besar dan spasi", " SKU ; Stok \n A-1 ; 10 "],
  ["nama kolom lain", "Kode Barang,Stock\nA-1,10"],
  ["stok lama dan stok baru sekaligus: yang baru dipakai", "sku,stok,stok baru\nA-1,3,10"],
])("mengenali kolomnya: %s", (_case, text) => {
  expect(read(text)).toEqual({ rows: [{ line: 2, sku: "A-1", stock: 10 }], skipped: [] });
});

describe("baris yang tidak bisa dipakai disebut nomornya, dan yang lain tetap dibaca", () => {
  const NOT_WHOLE = "angka stoknya tidak terbaca";
  it.each([
    ["kosong", "", NOT_WHOLE],
    ["negatif", "-1", NOT_WHOLE],
    ["pecahan", "1.5", NOT_WHOLE],
    ["ribuan bertitik, yang bisa berarti 1 atau 1000", "1.000", NOT_WHOLE],
    ["rumus", "=1+1", NOT_WHOLE],
    ["teks", "habis", NOT_WHOLE],
    ["bentuk angka lain", "1e3", NOT_WHOLE],
    ["terlalu besar", "1000000", NOT_WHOLE],
  ])("stok %s", (_case, stock, problem) => {
    expect(read(`sku;stok\nA-1;${stock}\nA-2;7`)).toEqual({ rows: [{ line: 3, sku: "A-2", stock: 7 }], skipped: [{ line: 2, problem }] });
  });

  it("SKU kosong", () => {
    expect(read("sku,stok\n,5\nA-2,7")).toEqual({ rows: [{ line: 3, sku: "A-2", stock: 7 }], skipped: [{ line: 2, problem: "SKU-nya kosong" }] });
  });

  it("SKU yang sama dengan angka berbeda: tidak ada yang ditebak", () => {
    const problem = "SKU-nya ditulis lebih dari sekali dengan angka berbeda";
    expect(read("sku,stok\nA-1,5\nA-2,7\nA-1,6\nA-1,5")).toEqual({
      rows: [{ line: 3, sku: "A-2", stock: 7 }],
      skipped: [{ line: 2, problem }, { line: 4, problem }, { line: 5, problem }],
    });
  });

  it("SKU yang sama dengan angka yang sama dihitung sekali", () => {
    expect(read("sku,stok\nA-1,5\nA-1,5")).toEqual({ rows: [{ line: 2, sku: "A-1", stock: 5 }], skipped: [] });
  });

  // Berkasnya dibaca di dalam satu permintaan. Kalau waktunya tumbuh kuadratik, satu unggahan menahan semua pengunjung lain.
  it("puluhan ribu baris dengan SKU yang sama tetap cepat dibaca", { timeout: 5_000 }, () => {
    expect(read(`sku,stok\n${"A-1,5\n".repeat(40_000)}`).rows).toEqual([{ line: 2, sku: "A-1", stock: 5 }]);
    expect(read(`sku,stok\n${"A-1,5\nA-1,6\n".repeat(20_000)}A-2,7`)).toMatchObject({ rows: [{ sku: "A-2" }], skipped: { length: 40_000 } });
  });
});

it("angka batasnya masih diterima", () => {
  expect(read("sku,stok\nA-1,0\nA-2,999999").rows.map(({ stock }) => stock)).toEqual([0, 999_999]);
});

it.each([
  ["Excel asli", Buffer.from("PK\u0003\u0004\u0014\u0000\u0006\u0000"), /^Berkas ini bukan CSV\./],
  ["teks UTF-16 dari Excel", Buffer.from("\uFEFFsku\tstok\nA-1\t5", "utf16le"), /^Berkas ini bukan CSV\./],
  ["petik yang tidak ditutup", Buffer.from('sku,stok\n"A-1,5\nA-2,7'), /^Ada tanda petik yang tidak ditutup/],
  ["berkas kosong", Buffer.from(""), /^Baris pertamanya harus memuat nama kolom/],
  ["tanpa nama kolom", Buffer.from("A-1,5\nA-2,7"), /^Baris pertamanya harus memuat nama kolom/],
  ["tanpa kolom stok", Buffer.from("sku,nama\nA-1,Kopi"), /^Baris pertamanya harus memuat nama kolom/],
  ["hanya nama kolom", Buffer.from("sku,stok\n"), /^Belum ada baris stok yang bisa dibaca\.$/],
  ["semua barisnya salah", Buffer.from("sku,stok\nA-1,habis"), /^Belum ada baris stok yang bisa dibaca\. Baris 2: angka stoknya tidak terbaca\.$/],
])("menolak %s dengan kalimat yang bisa ditindaklanjuti", (_case, content, message) => {
  expect(() => readStockSheet(content)).toThrow(BusinessError);
  expect(() => readStockSheet(content)).toThrow(message);
});
