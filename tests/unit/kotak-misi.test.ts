import { describe, expect, it } from "vitest";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { MissionBox } from "@/ui/mission-box";
import { markupOf, showDesk, textOf } from "./stage-view";

const NAMED = /<button[^>]*>(?:(?!<\/button>).)*Kirim perintah/; // Di meja yang sempit tulisannya hanya untuk pembaca layar.

it("Panggung Demo punya kotak yang sama di meja pemilik", () => {
  expect(showDesk()).toContain("Perintah untuk Restu Tagih pesanan yang belum dibayar Rekap penjualan hari ini Perbarui stok dari berkas CSV Kirim perintah");
  expect(showDesk({ isMissionActive: true })).toContain("Restu mengerjakan satu misi tiap kali.");
});

describe("kotak perintah misi", () => {
  const box = (isBusy = false, props = {}) => markupOf(MissionBox, { templates: MISSION_TEMPLATES, isBusy, text: "", onText: () => {}, onSend: async () => null, ...props });

  it("berisi satu kotak bernama, templat yang tinggal ditekan, dan tombol yang menyebut hasilnya", () => {
    const html = box();
    expect(textOf(html).trim()).toBe("Perintah untuk Restu Tagih pesanan yang belum dibayar Rekap penjualan hari ini Perbarui stok dari berkas CSV Kirim perintah");
    expect(html).toMatch(/<label for="([^"]+)"[^>]*>Perintah untuk Restu<\/label>.*<textarea id="\1"[^>]*maxLength="300"/);
  });

  it("yang dibuka dengan perintah yang sudah tertulis memperlihatkan kotaknya dulu, lalu contohnya", () => {
    const [bill] = MISSION_TEMPLATES;
    expect(textOf(box(false, { text: bill.text, isBoxFirst: true })).trim()).toBe(`Perintah untuk Restu ${bill.text} Kirim perintah ${MISSION_TEMPLATES.map(({ title }) => title).join(" ")}`);
  });

  it("contoh yang berkasnya belum ada mengantar ke tempat mengunggahnya, dan yang lain tetap mengisi kotaknya", () => {
    const html = box(false, { templates: MISSION_TEMPLATES.map((template, index) => ({ ...template, needsUpload: index === 2 })) });
    expect(html.match(/<a [^>]*href="\/katalog#perbarui-stok"/g)).toHaveLength(1);
    expect(textOf(html)).toContain("Perbarui stok dari berkas CSV Unggah dulu di Katalog");
    expect(html.match(/<button type="button"/g)).toHaveLength(2);
    expect(box()).not.toContain("Katalog");
  });

  it("selama misi lain belum selesai, tombolnya tidak bisa dipakai dan sebabnya disebut", () => {
    const html = box(true);
    expect(textOf(html)).toContain("Restu mengerjakan satu misi tiap kali. Kirim yang berikutnya sesudah misi ini selesai.");
    expect(html.match(NAMED)?.[0]).toContain('aria-disabled="true"');
    expect(box()).not.toMatch(/aria-disabled="true"|satu misi tiap kali/);
  });
});
