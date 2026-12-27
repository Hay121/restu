import { describe, expect, it } from "vitest";
import { CUSTOMERS } from "@/db/seed/data";
import { FACES } from "@/ui/art/faces";
import { Avatar, initialsOf, toneOf } from "@/ui/avatar";
import { markupOf, textOf } from "./stage-view";

const NAMES = Object.values(CUSTOMERS).map(({ displayName }) => displayName);

describe("inisial pelanggan", () => {
  it.each([
    ["Sari Wulandari", "SW"],
    ["Dimas", "D"],
    ["Mbak Intan", "I"], // Sapaannya bukan nama.
    ["Bu Ratna", "R"],
    ["pak budi santoso wijaya", "BS"],
    ["Mas", "M"],
    ["  ", "?"],
  ])("%o menjadi %o", (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe("warna pelanggan", () => {
  it("selalu sama untuk nama yang sama", () => {
    expect(toneOf("Sari Wulandari")).toBe(toneOf("Sari Wulandari"));
  });

  it("pelanggan toko contoh memakai semua warnanya, jadi mudah dibedakan di daftar", () => {
    expect(new Set(NAMES.map(toneOf)).size).toBe(6);
  });

  it("tidak memakai warna kendali, supaya tidak disangka status (PRD §7.3)", () => {
    for (const name of NAMES) expect(toneOf(name)).not.toMatch(/agen|tunggu|restu|tolak|manual/);
  });
});

describe("wajah", () => {
  it("setiap pelanggan toko contoh dan pemiliknya punya wajah sendiri", () => {
    expect([...FACES.keys()].sort()).toEqual([...NAMES, "Rina"].sort());
  });

  it("nama lain memakai inisialnya", () => {
    expect(textOf(markupOf(Avatar, { name: "Budi Santoso" })).trim()).toBe("BS");
    expect(textOf(markupOf(Avatar, { name: "Sari Wulandari" })).trim()).toBe("");
  });

  it.each(["Sari Wulandari", "Budi Santoso"])("%s: hiasan saja, karena namanya selalu ditulis di sebelahnya", (name) => {
    expect(markupOf(Avatar, { name })).toMatch(/^<(svg|span)[^>]* aria-hidden="true"/);
  });
});
