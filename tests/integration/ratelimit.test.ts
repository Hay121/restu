import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { takeSlot } from "@/lib/ratelimit";
import { cleanUp, owner } from "./helpers";

const scope = `uji:${randomUUID()}`;
const noon = new Date("2026-12-24T05:00:00Z");
const take = (now: Date) => takeSlot({ scope, limit: 5, windowSeconds: 3_600, now });

afterAll(async () => {
  await owner`delete from usage_counters where scope = ${scope}`;
  await cleanUp();
});

it("dari 20 permintaan serentak dengan batas 5, tepat 5 yang lolos", async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => take(noon)));
  expect(results.filter(Boolean)).toHaveLength(5);

  const [counter] = await owner`select count from usage_counters where scope = ${scope}`;
  expect(counter?.count).toBe(5);
});

it("jatahnya kembali di jam berikutnya", async () => {
  expect(await take(new Date("2026-12-24T05:59:59Z"))).toBe(false);
  expect(await take(new Date("2026-12-24T06:00:00Z"))).toBe(true);
});
