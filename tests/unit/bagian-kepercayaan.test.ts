import { describe, expect, it } from "vitest";
import type { TrustView } from "@/agent/trust/view";
import { Trust } from "@/ui/mandate/trust";
import { markupOf, textOf } from "./stage-view";

type Pattern = TrustView["patterns"][number];
const pattern: Pattern = { key: "discount:15-20", name: "diskon 15–20%", streak: 3, approved: 4, edited: 1, rejected: 0, progress: { kind: "counting", left: 2 } };
const htmlOf = (...patterns: Partial<Pattern>[]) => markupOf(Trust, { target: 5, patterns: patterns.map((change) => ({ ...pattern, ...change })) });
const filledIn = (html: string) => html.split("bg-restu").length - 1;

describe("bagian Naik Kepercayaan", () => {
  it("menjelaskan aturannya dengan ambang yang berlaku, dan bahwa pemilik yang memutuskan", () => {
    const shown = textOf(htmlOf());
    expect(shown).toContain("Sesudah 5 persetujuan berturut-turut tanpa ubahan");
    expect(shown).toContain("Batasnya hanya naik kalau kamu menyetujui usulan itu.");
    expect(shown).toContain("Belum ada yang dihitung.");
  });

  it("menampilkan rentetan dari targetnya dan rekam jejaknya", () => {
    const html = htmlOf({});
    expect(textOf(html)).toMatch(/diskon 15–20% 3 dari 5 .*Kurang 2 persetujuan lagi tanpa ubahan\. 4 disetujui, 1 diubah/);
    expect(textOf(html)).not.toMatch(/ditolak|Belum ada yang dihitung/);
    expect(filledIn(html)).toBe(3);
  });

  it.each<[Pattern["progress"], string, boolean]>([
    [{ kind: "proposed" }, "Usulan kenaikannya menunggu keputusanmu.", true],
    [{ kind: "queued" }, "Menunggu usulan lain untuk batas yang sama kamu putuskan.", true],
    [{ kind: "held", until: new Date("2027-01-07T18:00:00Z") }, "Ditahan sampai 8 Jan 2027, karena kamu menolak permintaan sebesar ini atau lebih kecil.", true],
    [{ kind: "due", to: 20 }, "Rentetannya sudah genap. Persetujuan berikutnya mengajukan usulannya lagi.", true],
    [{ kind: "unused" }, "Tidak diusulkan selama aksi ini tidak boleh otomatis.", false],
    [{ kind: "automatic" }, "Sudah otomatis, jadi tidak ditanyakan lagi.", false],
    [{ kind: "highest" }, "Di atas batas tertinggi yang bisa diusulkan.", false],
  ])("%j", (progress, sentence, hasCount) => {
    const html = htmlOf({ progress, streak: 5 });
    expect(textOf(html)).toContain(sentence);
    expect(textOf(html).includes("5 dari 5")).toBe(hasCount);
    expect(html.includes('href="/restu"')).toBe(progress.kind === "proposed");
  });

  // Sesudah usulannya kedaluwarsa, rentetannya bisa lebih panjang daripada targetnya.
  it("rentetan yang melewati target tetap ditulis penuh", () => {
    const html = htmlOf({ streak: 7, progress: { kind: "due", to: 20 } });
    expect(textOf(html)).toContain("5 dari 5");
    expect(filledIn(html)).toBe(5);
  });
});
