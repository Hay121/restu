import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { canBypassRls } from "@/db/health";
import { withoutTenant } from "@/db/tenant";
import { cleanUp, owner } from "./helpers";

vi.mock("@/db/health", { spy: true });

afterAll(() => cleanUp());

it("menjawab 200 bila basis data hidup dan perannya tidak bisa melewati RLS", async () => {
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok", checks: { database: "ok", isolation: "ok" } });
});

it.each([
  ["basis data tidak menjawab", () => Promise.reject(new Error("mati, buatan tes"))],
  ["perannya bisa melewati RLS", () => Promise.resolve(true)],
])("menjawab 503 bila %s", async (_, answer) => {
  vi.mocked(canBypassRls).mockImplementationOnce(answer);
  expect((await GET()).status).toBe(503);
});

it("mengenali peran yang bisa melewati RLS", async () => {
  expect(await withoutTenant(canBypassRls)).toBe(false);
  expect(await drizzle({ client: owner }).transaction(canBypassRls)).toBe(true);
});
