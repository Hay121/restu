import { describe, expect, it } from "vitest";
import type { Trace } from "@/agent/trace/read";
import { printNext } from "@/ui/trace/use-printing";

const run = (id: string, ...lines: string[]) => ({ id, events: lines.map((line) => ({ kind: "note", id: line, text: line })) as Trace["events"] });
const opened = printNext(null, [run("r1", "1", "2")], false);

describe("baris Jejak yang tercetak", () => {
  it("yang sudah ada saat dibuka langsung tampil, yang menyusul tercetak satu per satu", () => {
    expect(opened.delays).toEqual({});
    expect(printNext(opened, [run("r1", "1", "2", "3", "4")], false).delays).toEqual({ "r1/3": 0, "r1/4": 140 });
  });

  it("baris pekerjaan baru tetap tercetak walau nomornya sama dengan milik pekerjaan lama", () => {
    expect(printNext(opened, [run("r2", "1"), run("r1", "1", "2")], false).delays).toEqual({ "r2/1": 0 });
  });

  it("tidak dicetak ulang saat kembali ke pelanggan yang sudah pernah dibuka", () => {
    const printed = printNext(opened, [run("r1", "1", "2", "3")], false);
    const away = printNext(printNext(printed, [], true), [run("r9", "1")], false);
    expect(away.delays).toEqual({});
    expect(printNext(printNext(away, [], true), [run("r1", "1", "2", "3")], false).delays).toEqual({});
  });

  it("keadaannya tetap objek yang sama selama tidak ada yang berubah", () => {
    expect(printNext(opened, [run("r1", "1", "2")], false)).toBe(opened);
    const loading = printNext(opened, [], true);
    expect(printNext(loading, [], true)).toBe(loading);
  });
});
