import { expect, it } from "vitest";
import { GUIDE, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { Stage } from "@/ui/stage/stage";
import { calmStage, markupOf, textOf } from "./stage-view";

const show = (isShared = false) =>
  textOf(markupOf(Stage, { initial: calmStage, storeName: "Kopi Tepi Hujan", ownerName: "Rina", isShared, guide: GUIDE, missions: MISSION_TEMPLATES, header: null, children: null }));

it("tokonya bisa dikembalikan ke awal dari Panggung", () => {
  expect(show()).toContain("Kembalikan ke awal");
  expect(show()).not.toContain("juri");
  expect(show(true)).toContain("dibuka bersama juri lain");
});

it("langkah Panduan berikutnya langsung terlihat", () => {
  expect(show()).toContain(`1. ${GUIDE[0]?.title}`);
  expect(show()).toContain("0 dari 9 langkah selesai");
});
