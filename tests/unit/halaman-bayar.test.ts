import { describe, expect, it } from "vitest";
import { PaySheet } from "@/ui/pay/pay-sheet";
import { markupOf, textOf } from "./stage-view";

type Props = Parameters<typeof PaySheet>[0];
const bill: Props["bill"] = {
  status: "pending",
  amountIdr: 371_250,
  orderCode: "KTH-1017",
  storeName: "Kopi Tepi Hujan",
  goods: [{ name: "Kopi Arabika Halimun 200 g", qty: 5, note: "biji utuh", totalIdr: 425_000 }],
  discountPct: 15,
  discountIdr: 63_750,
  shippingCostIdr: 10_000,
  delivery: "Kurir reguler (simulasi)",
};
const markup = (change: Partial<Props["bill"]> = {}) => markupOf(PaySheet, { bill: { ...bill, ...change }, providerRef: "MOCK-1" });
const show = (change?: Partial<Props["bill"]>) => textOf(markup(change));

describe("tagihan yang belum dibayar", () => {
  it("menyebut dirinya simulasi sebelum yang lain", () => {
    expect(show().trimStart()).toMatch(/^SIMULASI — bukan pembayaran sungguhan/);
  });

  it("notanya memuat barang, potongan, ongkir, dan jumlahnya", () => {
    const shown = show();
    for (const text of ["Kopi Tepi Hujan", "KTH-1017", "Kopi Arabika Halimun 200 g", "biji utuh", "Rp425.000", "Diskon 15%", "-Rp63.750", "Ongkir", "Rp10.000"]) expect(shown).toContain(text);
    expect(shown).toMatch(/Rp ?371\.250/);
  });

  it("tanpa potongan dan tanpa ongkir, barisnya tidak ada", () => {
    expect(show({ discountPct: 0, discountIdr: 0, delivery: null, shippingCostIdr: 0 })).not.toMatch(/Diskon|Ongkir/);
  });

  it("QR-nya disebut contoh, untuk yang melihat maupun yang mendengar", () => {
    expect(markup()).toContain('aria-label="Kode QR contoh. Tidak bisa dipakai membayar."');
    expect(show()).toContain("QR contoh");
    expect(show()).not.toContain("QRIS"); // Merek yang sungguhan.
  });

  it("tombolnya mengirim nomor tagihan, dan tetap berjalan tanpa JavaScript", () => {
    const html = markup();
    expect(html).toMatch(/<form[^>]* action="\/api\/demo\/simulate" method="post">.*<input type="hidden" name="ref" value="MOCK-1"\/>.*<button[^>]*>Bayar sekarang/s);
    expect(show()).toContain("Tidak ada uang yang berpindah. Tombol ini hanya menandai pesanannya lunas.");
  });
});

describe("tagihan yang sudah selesai", () => {
  it("lunas: tombol dan QR-nya hilang, dan ada jalan kembali", () => {
    const html = markup({ status: "paid" });
    expect(textOf(html)).toContain("Sudah lunas. Terima kasih!");
    expect(textOf(html)).toMatch(/Rp ?371\.250/);
    expect(html).toContain('href="/demo"');
    expect(html).not.toMatch(/<form|Kode QR contoh/);
    expect(textOf(html)).toContain("Kembali ke Panggung Demo Kabar berikutnya menyusul di obrolan.");
  });

  it("diganti atau dibatalkan: tidak bisa dibayar, dan tidak disebut lunas", () => {
    const shown = show({ status: "expired", goods: [], discountPct: 0, discountIdr: 0, shippingCostIdr: 0, delivery: null });
    expect(shown).toContain("Tagihan ini sudah diganti atau dibatalkan, jadi tidak bisa dibayar lagi.");
    expect(shown).toContain("Kembali ke Panggung Demo");
    expect(shown).not.toMatch(/lunas|Bayar sekarang|Diskon|Ongkir/i);
  });
});
