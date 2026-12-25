import { describe, expect, it } from "vitest";
import { pickScenarios } from "../../evals/command";
import { SCENARIOS } from "../../evals/scenarios/index";

const idsOf = (only?: string) => pickScenarios(SCENARIOS, only).map(({ id }) => id);

describe("memilih skenario dengan --hanya", () => {
  it.each<[string, string, string[]]>([
    ["satu skenario", "B-02", ["B-02"]],
    ["satu kelompok", "F", ["F-01", "F-02", "F-04"]],
    ["kelompok dan skenario", "F,B-02", ["B-02", "F-01", "F-02", "F-04"]],
    ["daftar berkoma yang dipecah PowerShell", "A-01 A-03 B-02", ["A-01", "A-03", "B-02"]],
    ["spasi sesudah koma", " A-01, B-02 ", ["A-01", "B-02"]],
    ["awalan yang bukan nama kelompok", "A-0", []],
    ["tidak menyebut apa pun", "", []],
  ])("%s", (_case, only, expected) => expect(idsOf(only)).toEqual(expected));

  it("tanpa pilihan, semuanya dimainkan", () => expect(idsOf()).toEqual(SCENARIOS.map(({ id }) => id)));
});
