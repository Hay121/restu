import { expect, it } from "vitest";
import { isSameOrigin } from "@/lib/http";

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
