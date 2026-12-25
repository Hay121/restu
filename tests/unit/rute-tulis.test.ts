import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Rute baru yang mengubah data tidak boleh terlupa: dibatasi per toko atau per pengunjung, atau hanya menerima pemanggil
// yang membawa rahasia. isSameSecret: webhook Telegram, yang rahasianya di header miliknya sendiri.
const GUARDS = /\b(ownerRequest|ownerAction|take\w*Slot|isFromScheduler|isGenuine|isSameSecret)\(/;

it("setiap rute yang mengubah data punya batas laju atau rahasia", () => {
  const routes = globSync("src/app/api/**/route.ts").map((path) => ({ path, code: readFileSync(path, "utf8") }));
  const writing = routes.filter(({ code }) => /export (const|async function|function) (POST|PUT|PATCH|DELETE)\b/.test(code));
  expect(writing.length).toBeGreaterThan(10);
  expect(writing.filter(({ code }) => !GUARDS.test(code)).map(({ path }) => path)).toEqual([]);
});
