import { expect, it } from "vitest";
import { anonymousVisitorId, isSameOrigin } from "@/lib/http";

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

// Vercel menaruh alamat pengunjung paling depan. Sisanya alamat perantara, yang sama untuk banyak orang.
it("pengunjung dikenali dari alamat IP pertama, tanpa menyimpan alamatnya", () => {
  const visitor = (addresses: string) => anonymousVisitorId(new Request("http://localhost:3000/", { headers: { "x-forwarded-for": addresses } }));
  expect(visitor("203.0.113.7, 10.0.0.1")).toBe(visitor("203.0.113.7, 10.0.0.2"));
  expect(visitor("203.0.113.7, 10.0.0.1")).not.toBe(visitor("203.0.113.8, 10.0.0.1"));
  expect(visitor("203.0.113.7")).not.toContain("203.0.113.7");
});
