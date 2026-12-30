import { describe, expect, it } from "vitest";
import { stopFor } from "@/ui/stage/scroller";

const top = 52; // Di ponsel judul sisi pemiliknya ikut menggulung, setinggi 52 px, lalu kartunya.

describe("seberapa jauh meja digulung supaya kartunya terlihat utuh", () => {
  it("tidak digulung bila semuanya muat", () => {
    expect(stopFor({ top, height: 300, room: 420 })).toBe(0);
    expect(stopFor({ top, height: 368, room: 420 })).toBe(0);
  });

  it("yang mengalah lebih dulu judulnya, seluruhnya, supaya tidak terpotong di tengahnya", () => {
    expect(stopFor({ top, height: 369, room: 420 })).toBe(top);
    expect(stopFor({ top, height: 420, room: 420 })).toBe(top);
  });

  // Tombolnya lebih penting daripada kepala kartunya.
  it("kartu yang lebih tinggi daripada layarnya digulung sampai kakinya terlihat", () => {
    expect(stopFor({ top, height: 500, room: 420 })).toBe(132);
  });

  it("di layar lebar judulnya tidak ikut menggulung, jadi tidak ada gulungan yang negatif", () => {
    expect(stopFor({ top: 0, height: 300, room: 416 })).toBe(0);
    expect(stopFor({ top: 0, height: 416, room: 416 })).toBe(0);
  });
});
