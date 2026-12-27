import { describe, expect, it } from "vitest";
import { Prose } from "@/ui/prose";
import { markupOf } from "./stage-view";

// Yang diperiksa susunannya, bukan kelas tampilannya.
const show = (text: string) => markupOf(Prose, { text }).replaceAll(/ class="[^"]*"/g, "");

describe("tulisan panjang dari AI", () => {
  it("baris bernomor jadi daftar, dan kalimat di sekitarnya tetap paragraf", () => {
    const html = show("Penagihan selesai:\n\n1. KTH-1011 dilewati, sudah lunas.\n2. Dua pesan terkirim.\n\nBesok kuperiksa lagi.");
    expect(html).toBe(
      '<div><p>Penagihan selesai:</p><ol start="1"><li><span>KTH-1011</span> dilewati, sudah lunas.</li><li>Dua pesan terkirim.</li></ol><p>Besok kuperiksa lagi.</p></div>',
    );
  });

  it("nomornya tetap berlanjut walau diselingi rincian", () => {
    expect(show("1. Bu Ratna\n- Rp204.000\n- 30 jam\n2. Fajar")).toBe(
      '<div><ol start="1"><li>Bu Ratna</li></ol><ul><li>Rp204.000</li><li>30\u00a0jam</li></ul><ol start="2"><li>Fajar</li></ol></div>',
    );
  });

  it("tanda tebal Markdown dibuang, dan ganti baris biasa tidak memulai paragraf baru", () => {
    expect(show("**Rekap hari ini**\nOmzet Rp148.000")).toBe("<div><p>Rekap hari ini\nOmzet Rp148.000</p></div>");
  });

  it("jam dan jumlah di awal baris bukan nomor daftar", () => {
    expect(show("12.00 WIB kurir datang.\n3 pesan terkirim.")).toBe("<div><p>12.00\u00a0WIB kurir datang.\n3\u00a0pesan terkirim.</p></div>");
  });
});
