import { describe, expect, it } from "vitest";
import { GUIDE } from "@/domain/demo/scenarios";
import { Guide } from "@/ui/stage/guide";
import { markupOf, textOf } from "./stage-view";

// Bilahnya saja, tanpa isi daftar periksanya.
const markup = (done: number[], steps = GUIDE) => markupOf(Guide, { steps, done, onPick: () => {} });
const bar = (done: number[], steps = GUIDE) => textOf(markup(done, steps).split("<dialog")[0] ?? "").trim();
const rows = (done: number[]) => markup(done).split("<li").slice(1).map(textOf);

describe("bilah Panduan", () => {
  it("menawarkan langkah pertama yang belum selesai, beserta yang patut dilihat", () => {
    expect(bar([])).toBe(`1. Pesanan biasa Panduan 0/9 0 dari 9 langkah selesai ${GUIDE[0]?.hint}`);
    expect(bar([1, 2, 4])).toBe(`3. Bayar sampai kurir Panduan 3/9 3 dari 9 langkah selesai ${GUIDE[2]?.hint}`);
  });

  it("sesudah semuanya selesai, menunjukkan ke mana selanjutnya", () => {
    const all = GUIDE.map(({ number }) => number);
    expect(bar(all)).toBe("Panduan 9/9 9 dari 9 langkah selesai Semua langkah sudah kamu coba. Catatan lengkapnya ada di Audit .");
    expect(markup(all)).toContain('href="/audit"');
  });

  it("langkah yang fiturnya dimatikan tidak ikut dihitung, walau pernah dikerjakan", () => {
    expect(bar([1, 7], GUIDE.filter(({ number }) => number !== 7))).toContain("Panduan 1/8");
  });
});

describe("daftar periksa", () => {
  it("memuat semua langkah, dan yang selesai disebut selesai", () => {
    const shown = rows([2]);
    expect(shown).toHaveLength(GUIDE.length);
    GUIDE.forEach(({ title, hint, number }, index) => {
      expect(shown[index]).toContain(hint);
      expect(shown[index]?.includes(`${title} sudah selesai`)).toBe(number === 2);
    });
  });

  it("tombolnya menyebut apa yang dikerjakannya", () => {
    const buttons = rows([]).map((row) => row.match(/(Isi teksnya|Isi perintahnya|Buka pesanannya) untuk langkah (\d)/)?.slice(1));
    expect(buttons).toEqual(GUIDE.map(({ number }) => [number === 3 ? "Buka pesanannya" : number === 5 ? "Isi perintahnya" : "Isi teksnya", String(number)]));
  });
});
