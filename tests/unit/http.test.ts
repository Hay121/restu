import { expect, it } from "vitest";
import { anonymousVisitorId, isFromScheduler, isSameOrigin, isSameSecret } from "@/lib/http";

const requestFrom = (origin?: string) =>
  new Request("http://localhost:3000/", { headers: { host: "localhost:3000", ...(origin && { origin }) } });

it.each([
  ["halaman kita sendiri", "http://localhost:3000", true],
  ["situs lain", "https://situs-lain.example", false],
  ["asal yang disembunyikan", "null", false],
  ["permintaan tanpa header Origin", undefined, false],
])("asal permintaan: %s", (_, origin, expected) => {
  expect(isSameOrigin(requestFrom(origin))).toBe(expected);
});

it.each([
  ["sama", "rahasia-toko", "rahasia-toko", true],
  ["beda di huruf terakhir", "rahasia-tokO", "rahasia-toko", false],
  ["beda panjang", "rahasia", "rahasia-toko", false],
  ["tidak dibawa", null, "rahasia-toko", false],
  ["belum diisi di pihak kita", "undefined", undefined, false],
  ["kosong di kedua pihak", "", "", false],
])("rahasia yang %s", (_, given, expected, isSame) => {
  expect(isSameSecret(given, expected)).toBe(isSame);
});

it("rute penjadwal hanya terbuka untuk pembawa rahasianya", () => {
  const isAllowed = (authorization?: string) => isFromScheduler(new Request("http://localhost:3000/", { headers: { ...(authorization && { authorization }) } }));
  expect(isAllowed(`Bearer ${process.env.INTERNAL_CRON_SECRET}`)).toBe(true);
  expect(isAllowed("Bearer salah")).toBe(false);
  expect(isAllowed(process.env.INTERNAL_CRON_SECRET)).toBe(false);
  expect(isAllowed()).toBe(false);
});

// Vercel menaruh alamat pengunjung paling depan. Sisanya alamat perantara, yang sama untuk banyak orang.
it("pengunjung dikenali dari alamat IP pertama, tanpa menyimpan alamatnya", () => {
  const visitor = (addresses: string) => anonymousVisitorId(new Request("http://localhost:3000/", { headers: { "x-forwarded-for": addresses } }));
  expect(visitor("203.0.113.7, 10.0.0.1")).toBe(visitor("203.0.113.7, 10.0.0.2"));
  expect(visitor("203.0.113.7, 10.0.0.1")).not.toBe(visitor("203.0.113.8, 10.0.0.1"));
  expect(visitor("203.0.113.7")).not.toContain("203.0.113.7");
});
