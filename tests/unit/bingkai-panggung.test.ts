import { describe, expect, it } from "vitest";
import { GUIDE, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import type { StageView } from "@/agent/trace/stage";
import { Stage } from "@/ui/stage/stage";
import { calmStage, markupOf, textOf } from "./stage-view";

const show = (isShared = false, change: Partial<StageView> = {}) =>
  textOf(markupOf(Stage, { initial: { ...calmStage, ...change }, storeName: "Kopi Tepi Hujan", ownerName: "Rina", isShared, guide: GUIDE, missions: MISSION_TEMPLATES, header: null, children: null }));

it("tokonya bisa dikembalikan ke awal dari Panggung", () => {
  expect(show()).toContain("Kembalikan ke awal");
  expect(show()).not.toContain("juri");
  expect(show(true)).toContain("dibuka bersama juri lain");
});

describe("detik pertama di Panggung", () => {
  const rules = "Kamu jadi pelanggan sekaligus pemiliknya.";
  const untouched = { conversation: null };

  it("mejanya menerangkan ketiga panelnya, dan yang belum perlu dilihat disimpan dulu", () => {
    const shown = show(false, untouched);
    expect(shown).toMatch(/Kamu jadi pelanggan sekaligus pemiliknya\. .*Pelanggan .*Jejak .*Meja pemilik .*kamu yang memutuskan/i);
    for (const later of ["Kirim perintah", "Pesanan Sari", "Belum ada yang perlu kamu putuskan"]) expect(shown).not.toContain(later);
  });

  it.each<[string, Partial<StageView>]>([
    ["sudah ada percakapannya", {}],
    ["satu langkah Panduan sudah dicoba", { ...untouched, guideDone: [2] }],
    ["Restu dijeda sebelum apa pun terjadi", { ...untouched, agent: { ...calmStage.agent, isPaused: true } }],
  ])("tidak diterangkan lagi bila %s", (_, change) => {
    expect(show(false, change)).not.toContain(rules);
    expect(show(false, change)).toContain("Belum ada yang perlu kamu putuskan.");
    expect(show(false, change)).toContain("Kirim perintah");
  });
});

it("langkah Panduan berikutnya langsung terlihat", () => {
  expect(show()).toContain(`1. ${GUIDE[0]?.title}`);
  expect(show()).toContain("0 dari 9 langkah selesai");
});
