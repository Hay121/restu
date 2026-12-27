import { describe, expect, it } from "vitest";
import { stopFor } from "@/ui/stage/scroller";

// Meja pemilik di ponsel: judul mejanya 48 px, sosok Restu sampai 116 px, lalu kartunya.
const above = 48;
const top = 116;

describe("seberapa jauh meja digulung supaya kartunya terlihat utuh", () => {
  it("tidak digulung bila semuanya muat", () => {
    expect(stopFor({ top, height: 300, above, room: 420 })).toBe(0);
    expect(stopFor({ top, height: 304, above, room: 420 })).toBe(0);
  });

  it("yang mengalah lebih dulu judul mejanya, lalu sosok Restu, tanpa terpotong di tengahnya", () => {
    expect(stopFor({ top, height: 340, above, room: 420 })).toBe(42); // Restu masih terlihat utuh.
    expect(stopFor({ top, height: 400, above, room: 420 })).toBe(top); // Kartunya saja.
  });

  // Tombolnya lebih penting daripada kepala kartunya.
  it("kartu yang lebih tinggi daripada layarnya digulung sampai kakinya terlihat", () => {
    expect(stopFor({ top, height: 500, above, room: 420 })).toBe(196);
  });

  it("di layar lebar judulnya tidak ikut menggulung, jadi tidak ada gulungan yang negatif", () => {
    expect(stopFor({ top: 68, height: 300, above: 0, room: 416 })).toBe(0);
    expect(stopFor({ top: 68, height: 380, above: 0, room: 416 })).toBe(68);
  });
});
