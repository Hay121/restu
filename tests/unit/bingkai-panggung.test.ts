import { expect, it } from "vitest";
import { listScenarios, MISSION_TEMPLATES, SCENARIOS } from "@/domain/demo/scenarios";
import { Stage } from "@/ui/stage/stage";
import { calmStage, markupOf, textOf } from "./stage-view";

const show = (isShared = false) =>
  textOf(markupOf(Stage, { initial: calmStage, storeName: "Kopi Tepi Hujan", ownerName: "Rina", isShared, scenarios: SCENARIOS, missions: MISSION_TEMPLATES, header: null, children: null }));

it("tokonya bisa dikembalikan ke awal dari Panggung", () => {
  expect(show()).toContain("Kembalikan ke awal");
  expect(show()).not.toContain("juri");
  expect(show(true)).toContain("dibuka bersama juri lain");
});

it("skenario yang fiturnya dimatikan ikut hilang dari Panggung", () => {
  const numbers = (mayAttachProof: boolean) => listScenarios({ mayAttachProof }).map(({ number }) => number);
  expect(numbers(true)).toEqual(SCENARIOS.map(({ number }) => number));
  expect(numbers(false)).toEqual(numbers(true).filter((number) => number !== 7));
});

it("teks cepatnya urut menurut nomor skenarionya; misi yang bukan skenario cukup ada di kotak perintahnya", () => {
  const numbers = [...show().matchAll(/ (\d)\. /g)].map(([, number]) => Number(number));
  expect(numbers).toEqual([1, 2, 4, 5, 6, 7, 8]);
  expect(show().match(/Rekap penjualan hari ini/g)).toHaveLength(1);
});
