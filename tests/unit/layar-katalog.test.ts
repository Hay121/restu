import { describe, expect, it, vi } from "vitest";
import type { CatalogItem } from "@/domain/catalog/list";
import { CatalogList } from "@/ui/console/catalog-list";
import { StockUpload, UploadResult } from "@/ui/console/stock-upload";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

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

it("batas kirimnya tidak mengulang nama barang yang sudah tertulis di atasnya", () => {
  expect(show(product({ name: "Cold Brew", limits: "Cold Brew hanya bisa dikirim dengan layanan instan." }))).toMatch(/Cold Brew .* Hanya bisa dikirim dengan layanan instan\./);
});

it("rak yang makin penuh memperlihatkan makin banyak barang, paling banyak tiga", () => {
  const drawn = (available: number) => markupOf(CatalogList, { products: [product({ available })] }).split('viewBox="0 0 64 64"').length - 1;
  expect([0, 1, 5, 6, 11, 500].map(drawn)).toEqual([1, 1, 1, 2, 3, 3]);
});

describe("unggahan stok", () => {
  it("menuntun dari mengunduh daftarnya sampai mengunggahnya lagi, dan menyebut yang dihitung", () => {
    const html = markupOf(StockUpload, { storeSlug: "toko", command: "Perbarui stok." });
    expect(textOf(html)).toMatch(/sesudah kamu merestuinya\. .*Unduh daftar barangmu .*kode \(sku\) .*Ganti angka stoknya .*kecuali yang sudah dibayar dan tinggal menunggu kurir\. .*Unggah lagi di sini/);
    expect(html).toMatch(/<input type="file"[^>]*accept="\.csv,text\/csv"/);
    expect(html).toMatch(/<a href="\/api\/files\/example"[^>]*>Unduh daftar barangmu/);
  });

  it("memberi contoh isi lembarnya dengan barang tokonya sendiri, tanpa dibacakan dua kali", () => {
    const html = markupOf(StockUpload, { storeSlug: "toko", command: "Perbarui stok.", sample: [{ sku: "KTH-HLM", stock: 23 }] });
    expect(textOf(html)).toContain("sku stok KTH-HLM 23");
    expect(html).toMatch(/<span aria-hidden="true"[^>]*><b>sku<\/b>/);
  });

  const result = (change: object) => textOf(markupOf(UploadResult, { saved: { name: "stok.csv", changes: 3, skipped: [], ...change }, onContinue: () => {} }));

  it("sesudah tersimpan, menyebut yang akan berubah dan menunjukkan langkah berikutnya", () => {
    expect(result({})).toMatch(/stok\.csv tersimpan\. 3 barang siap diperbarui\. .*Lanjut ke Misi/);
    expect(result({ skipped: ["Baris 4: SKU-nya tidak ada di katalog."] })).toMatch(/3 barang siap diperbarui\. .*Yang dilewati: .*Baris 4: SKU-nya tidak ada di katalog\./);
  });

  it("yang semua barisnya salah tidak dicentang, dan barisnya disebut", () => {
    const skipped = ["Baris 2: SKU-nya tidak ada di katalog."];
    expect(result({ changes: 0, skipped })).toMatch(/Tidak ada stok yang bisa diperbarui dari stok\.csv ?\. .*Yang dilewati: .*Baris 2/);
    const html = markupOf(UploadResult, { saved: { name: "stok.csv", changes: 0, skipped }, onContinue: () => {} });
    expect(html).toContain("lucide-triangle-alert");
    expect(html).not.toContain("lucide-check");
  });

  it("tanpa perubahan, tidak menyuruh pemilik mengerjakan apa pun", () => {
    expect(result({ changes: 0 })).toMatch(/stok\.csv tersimpan\. Tidak ada stok yang perlu diperbarui\./);
    expect(result({ changes: 0 })).not.toContain("Lanjut ke Misi");
  });
});
