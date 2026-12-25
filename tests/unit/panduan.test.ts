import { describe, expect, it, vi } from "vitest";
import { GUIDE } from "@/domain/demo/scenarios";
import { Guide } from "@/ui/stage/guide";
import { openScreen } from "./live-view";
import { markupOf, textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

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

  // Juri kedua membuka toko yang semua langkahnya sudah dicentang juri pertama.
  it("di toko bersama, tidak mengaku kamu yang mencobanya, dan langkah yang sudah tercentang bisa dicoba lagi", () => {
    const all = GUIDE.map(({ number }) => number);
    const { html, press } = openScreen(Guide, { steps: GUIDE, done: all, onPick: vi.fn(), isShared: true });
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    expect(shown()).toContain("sudah pernah dicoba di toko bersama ini");
    expect(shown()).not.toContain("sudah kamu coba");
    press("untuk langkah 2");
    expect(shown()).toContain(`2. ${GUIDE[1]?.title}`);
    expect(shown()).toContain(GUIDE[1]?.hint);
    press("untuk langkah 6");
    expect(shown()).toContain(GUIDE[5]?.hint);
  });

  it("langkah yang fiturnya dimatikan tidak ikut dihitung, walau pernah dikerjakan", () => {
    expect(bar([1, 7], GUIDE.filter(({ number }) => number !== 7))).toContain("Panduan 1/8");
  });

  it("langkah yang dipilih dari daftarnya tetap ditawarkan sampai selesai", () => {
    const props = { steps: GUIDE, done: [1], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const offered = () => textOf(html()).match(/\d\. (.*?) Panduan/)?.[1];
    expect(offered()).toBe(GUIDE[1]?.title);
    press("untuk langkah 4");
    expect(props.onPick.mock.calls).toEqual([[GUIDE[3]]]);
    expect(offered()).toBe(GUIDE[3]?.title);
    props.done = [1, 4];
    expect(offered()).toBe(GUIDE[1]?.title);
  });
});

it.each([
  ["mati", false, "/demo?presentasi=1", "Nyalakan Mode Presentasi"],
  ["menyala", true, "/demo", "Matikan Mode Presentasi"],
])("selama Mode Presentasi %s, tautannya menuju sebaliknya", (_state, isPresenting, address, name) => {
  const html = markupOf(Guide, { steps: GUIDE, done: [], onPick: () => {}, isPresenting });
  expect(html.match(/<a [^>]*href="([^"]*)"[^>]*>([^<]*Mode Presentasi)</)?.slice(1)).toEqual([address, name]);
});

// Batas diskonnya bisa diubah pengunjung, dan langkah ketiga membutuhkan pesanan dari langkah pertama.
it("petunjuknya tetap benar sesudah batasnya diubah, dan menyebut langkah yang bergantung pada langkah lain", () => {
  expect(GUIDE[1]?.hint).not.toContain("10%");
  expect(GUIDE[2]?.hint).toMatch(/^Sesudah langkah 1,/);
  expect(textOf(markup([]))).toContain("Langkah 3 melanjutkan langkah 1, selebihnya bebas.");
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
