import { describe, expect, it } from "vitest";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { MissionBox } from "@/ui/mission-box";
import { markupOf, showDesk, textOf } from "./stage-view";

it("Panggung Demo punya kotak yang sama di meja pemilik", () => {
  expect(showDesk()).toContain("Perintah untuk Restu Tagih pesanan yang belum dibayar Rekap penjualan hari ini Perbarui stok dari berkas CSV Kirim perintah");
  expect(showDesk({ isMissionActive: true })).toContain("Restu mengerjakan satu misi tiap kali.");
});

describe("kotak perintah misi", () => {
  const box = (isBusy = false) => markupOf(MissionBox, { templates: MISSION_TEMPLATES, isBusy, text: "", onText: () => {}, onSend: async () => null });

  it("berisi satu kotak bernama, templat yang tinggal ditekan, dan tombol yang menyebut hasilnya", () => {
    const html = box();
    expect(textOf(html).trim()).toBe("Perintah untuk Restu Tagih pesanan yang belum dibayar Rekap penjualan hari ini Perbarui stok dari berkas CSV Kirim perintah");
    expect(html).toMatch(/<label for="([^"]+)"[^>]*>Perintah untuk Restu<\/label>.*<textarea id="\1"[^>]*maxLength="300"/);
  });

  it("selama misi lain belum selesai, tombolnya tidak bisa dipakai dan sebabnya disebut", () => {
    const html = box(true);
    expect(textOf(html)).toContain("Restu mengerjakan satu misi tiap kali. Kirim yang berikutnya sesudah misi ini selesai.");
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Kirim perintah<\/button>/);
    expect(box()).not.toMatch(/aria-disabled="true"|satu misi tiap kali/);
  });
});
