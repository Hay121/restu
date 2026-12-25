import { expect, it } from "vitest";
import { MISSION_TEMPLATES, SCENARIOS } from "@/domain/demo/scenarios";
import { Stage } from "@/ui/stage/stage";
import { calmStage, markupOf, textOf } from "./stage-view";

const show = (isShared = false) =>
  textOf(markupOf(Stage, { initial: calmStage, storeName: "Kopi Tepi Hujan", ownerName: "Rina", isShared, scenarios: SCENARIOS, missions: MISSION_TEMPLATES, header: null, children: null }));

it("tokonya bisa dikembalikan ke awal dari Panggung", () => {
  expect(show()).toContain("Kembalikan ke awal");
  expect(show()).not.toContain("juri");
  expect(show(true)).toContain("dibuka bersama juri lain");
});

it("teks cepatnya urut menurut nomor skenarionya, misi termasuk", () => {
  const numbers = [...show().matchAll(/ (\d)\. /g)].map(([, number]) => Number(number));
  expect(numbers).toEqual([...SCENARIOS, ...MISSION_TEMPLATES].map(({ number }) => number).sort());
});
