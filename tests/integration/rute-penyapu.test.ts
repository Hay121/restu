import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { tick } from "@/agent/runtime/tick";
import { POST } from "@/app/api/internal/tick/route";
import { cleanUp } from "./helpers";

const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));
vi.mock("@/agent/runtime/tick", () => ({ tick: vi.fn() }));

const secret = process.env.INTERNAL_CRON_SECRET ?? "";
const ring = (authorization?: string) =>
  POST(new Request("http://localhost:3000/api/internal/tick", { method: "POST", headers: authorization === undefined ? {} : { authorization } }));

beforeEach(() => vi.clearAllMocks());
afterAll(() => cleanUp());

it.each([
  ["tanpa rahasia", undefined],
  ["rahasianya kosong", "Bearer "],
  ["rahasianya salah", `Bearer ${secret}x`],
  ["rahasianya terpotong", `Bearer ${secret.slice(0, -1)}`],
  ["tanpa kata Bearer", secret],
])("ditolak: %s", async (_case, authorization) => {
  const response = ring(authorization);
  expect(response.status).toBe(401);
  expect(await response.text()).not.toContain(secret);
  expect(scheduled).not.toHaveBeenCalled();
});

// pg_net menunggu paling lama dua detik, jadi pekerjaannya tidak boleh ditunggu.
it("menjawab dulu, baru menyapu", async () => {
  expect(secret.length).toBeGreaterThanOrEqual(32);
  expect(ring(`Bearer ${secret}`).status).toBe(202);
  expect(tick).not.toHaveBeenCalled();
  await scheduled.mock.calls[0]?.[0]();
  expect(tick).toHaveBeenCalledOnce();
});
