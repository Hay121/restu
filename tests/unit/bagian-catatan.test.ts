import { describe, expect, it, vi } from "vitest";
import type { OwnerNote } from "@/domain/notes/owner-notes";
import { OwnerNotes } from "@/ui/mandate/owner-notes";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) })); // Hanya ada di dalam Next.js.

const written: OwnerNote = { id: "c1", text: "Jangan janjikan kirim di hari Minggu", source: "written", about: null };
const rejection: OwnerNote = { id: "c2", text: "Stok menipis", source: "rejection", about: "Beri diskon" };
const htmlOf = (...notes: OwnerNote[]) => markupOf(OwnerNotes, { notes, max: 20, maxLength: 200, draftKey: "toko-1-catatan" });

describe("bagian Catatan Pemilik", () => {
  it("menjelaskan gunanya, dan bahwa uang tetap diatur batasnya", () => {
    const shown = textOf(htmlOf());
    expect(shown).toContain("Restu membacanya di setiap pekerjaan.");
    expect(shown).toContain("Untuk uang, pakai batas di halaman ini, karena catatan tidak bisa mengubahnya.");
    expect(shown).toContain("Belum ada catatan.");
    expect(htmlOf()).toMatch(/<textarea[^>]*maxLength="200"/);
  });

  it("menampilkan tiap catatan dengan asalnya dan tombol hapusnya sendiri", () => {
    const html = htmlOf(written, rejection);
    expect(textOf(html)).toMatch(/2 dari 20 catatan\. .*Jangan janjikan kirim di hari Minggu Hapus .*Stok menipis Alasan menolak “Beri diskon” Hapus/);
    expect(textOf(html)).not.toContain("Belum ada catatan.");
    expect([...html.matchAll(/aria-label="(Hapus[^"]*)"/g)].map(([, name]) => name)).toEqual(["Hapus catatan: Jangan janjikan kirim di hari Minggu", "Hapus catatan: Stok menipis"]);
  });

  it("yang sudah penuh memberi tahu sebelum pemilik menulis", () => {
    const full = Array.from({ length: 20 }, (_, index) => ({ ...written, id: `c${index}` }));
    expect(textOf(htmlOf(...full))).toContain("20 dari 20 catatan. Hapus satu dulu untuk menulis yang baru.");
    expect(textOf(htmlOf(...full.slice(1)))).not.toContain("Hapus satu dulu");
  });
});
