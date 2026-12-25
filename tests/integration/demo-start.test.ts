import { randomUUID } from "node:crypto";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/demo/start/route";
import { auditLog, products, tenants } from "@/db/schema";
import { seedDemoStore } from "@/db/seed";
import { withTenant } from "@/db/tenant";
import { quotaDay } from "@/agent/llm/quota";
import { recordAudit } from "@/domain/audit/record";
import { purgeExpiredSandboxes } from "@/domain/demo/sandbox";
import * as settings from "@/lib/env";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { addHours, addMinutes } from "@/lib/time";
import { cleanUp, createStore, owner } from "./helpers";

vi.mock("@/domain/audit/record", { spy: true });
vi.mock("@/domain/demo/sandbox", { spy: true });

const created: { id: string }[] = [];
afterAll(async () => {
  await owner`delete from usage_counters where scope like 'sandbox:%'`;
  await cleanUp(...created);
});

type Visitor = { ip?: string; cookie?: string; headers?: Record<string, string>; body?: string; query?: string };

async function start({ ip = randomUUID(), cookie, headers, body, query = "" }: Visitor = {}) {
  const request = new NextRequest(`http://localhost:3000/api/demo/start${query}`, {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      "x-forwarded-for": ip,
      ...(cookie && { cookie: `${SESSION_COOKIE}=${cookie}` }),
      ...headers,
    },
    body,
  });
  const response = await POST(request);
  const tenantId = await tenantIn(response);
  if (tenantId) created.push({ id: tenantId });
  return { response, tenantId, location: response.headers.get("location") };
}

const cookieOf = (response: NextResponse) => response.cookies.get(SESSION_COOKIE)?.value;
const tenantIn = async (response: NextResponse) => (await readSessionToken(cookieOf(response)))?.tenantId;

describe("tombol Coba demo", () => {
  it("membuat toko demo lengkap, mencatatnya di audit, lalu membuka /demo", async () => {
    const { response, tenantId = "", location } = await start();
    expect(response.status).toBe(303);
    expect(location).toBe("/demo");

    const store = await withTenant(tenantId, async (tx) => ({
      tenant: (await tx.select().from(tenants))[0],
      products: await tx.select().from(products),
      audit: await tx.select().from(auditLog),
    }));
    expect(store.tenant).toMatchObject({ name: "Kopi Tepi Hujan", kind: "sandbox" });
    expect(store.products).toHaveLength(12);
    expect(store.audit).toMatchObject([{ actorType: "system", action: "sandbox.created", entityId: tenantId }]);
  });

  it("Mode Presentasi ikut terbawa, juga untuk yang tokonya sudah ada", async () => {
    const { response, location } = await start({ query: "?presentasi=1" });
    expect(location).toBe("/demo?presentasi=1");
    expect((await start({ query: "?presentasi=1", cookie: cookieOf(response) })).location).toBe("/demo?presentasi=1");
    expect((await start({ query: "?lain=https://contoh.test", cookie: cookieOf(response) })).location).toBe("/demo");
  });

  it("memasang cookie yang habis bersamaan dengan tokonya", async () => {
    const { response, tenantId = "" } = await start();
    const [tenant] = await withTenant(tenantId, (tx) => tx.select().from(tenants));
    expect(response.cookies.get(SESSION_COOKIE)).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    expect(tenant?.expiresAt).toEqual(new Date(response.cookies.get(SESSION_COOKIE)?.expires ?? 0));
  });

  it("memberi toko yang berbeda untuk tiap pengunjung", async () => {
    const [first, second] = await Promise.all([start(), start()]);
    expect(first.tenantId).toBeDefined();
    expect(second.tenantId).toBeDefined();
    expect(first.tenantId).not.toBe(second.tenantId);
  });

  it("mengembalikan pengunjung ke tokonya sendiri bila masih ada", async () => {
    const first = await start();
    const again = await start({ cookie: cookieOf(first.response) });
    expect(again.location).toBe("/demo");
    expect(again.tenantId).toBeUndefined();
  });

  it("membuat toko baru bila toko lamanya sudah terhapus", async () => {
    const first = await start();
    await owner`delete from tenants where id = ${first.tenantId ?? ""}`;
    const again = await start({ cookie: cookieOf(first.response) });
    expect(again.tenantId).toBeDefined();
    expect(again.tenantId).not.toBe(first.tenantId);
  });
});

describe("penyalahgunaan", () => {
  it.each([
    ["situs lain", { origin: "https://situs-lain.example" }],
    ["asal yang disembunyikan", { origin: "null" }],
  ])("menolak permintaan dari %s", async (_, headers) => {
    const { response, tenantId } = await start({ headers });
    expect(response.status).toBe(403);
    expect(tenantId).toBeUndefined();
  });

  it("menolak formulir yang isinya terlalu besar", async () => {
    const { response, tenantId } = await start({ body: `kode=${"x".repeat(1_000)}` });
    expect(response.status).toBe(413);
    expect(tenantId).toBeUndefined();
  });

  it("membatasi toko baru per alamat IP tanpa mengganggu alamat lain", async () => {
    const ip = randomUUID();
    const attempts = await Promise.all(Array.from({ length: 8 }, () => start({ ip })));
    expect(attempts.filter((attempt) => attempt.location === "/demo")).toHaveLength(5);
    expect(attempts.filter((attempt) => attempt.location === "/tertunda?alasan=batas")).toHaveLength(3);
    expect((await start()).location).toBe("/demo");

    const scopes = await owner`select scope from usage_counters where scope like ${`%${ip}%`}`;
    expect(scopes).toHaveLength(0);
  });

  it("tidak memotong jatah pengunjung bila tokonya gagal dibuat", async () => {
    const ip = randomUUID();
    for (let attempt = 1; attempt <= 6; attempt++) {
      vi.mocked(recordAudit).mockRejectedValueOnce(new Error("gangguan buatan tes"));
      expect((await start({ ip })).location).toBe("/tertunda?alasan=gangguan");
    }
    expect((await start({ ip })).location).toBe("/demo");
  });
});

describe("saat AI-nya tidak bisa dipakai", () => {
  const MODEL = "gemini-tur";
  const fake = settings.env();
  const useAi = (change: Partial<settings.Env> = {}) =>
    vi.spyOn(settings, "env").mockReturnValue({ ...fake, LLM_MODE: "live", LLM_MODEL_AGENT: MODEL, LLM_FALLBACK_CHAIN: [], LLM_DAILY_REQUEST_LIMITS: { [MODEL]: 20 }, ...change });
  const count = (scope: string, at: Date, times: number) => owner`insert into usage_counters (scope, window_start, count) values (${scope}, ${at.toISOString()}, ${times})`;
  const spendAll = () => count(`llm:${MODEL}`, quotaDay(new Date()), 20);
  const clear = () => owner`delete from usage_counters where scope in ${owner([`llm:${MODEL}`, `panggilan-ai:${MODEL}:gagal`])}`;
  beforeEach(async () => {
    await clear();
    return async () => {
      vi.mocked(settings.env).mockRestore();
      await clear();
    };
  });

  it("selama jatahnya masih ada, tokonya dibuka seperti biasa", async () => {
    useAi();
    await count(`llm:${MODEL}`, quotaDay(new Date()), 19);
    expect((await start()).location).toBe("/demo");
  });

  it("jatah habis: pengunjung melihat tayangan ulang tanpa menghabiskan jatah toko. Dari sana tokonya tetap bisa dibuka", async () => {
    useAi();
    await spendAll();
    const ip = randomUUID();
    for (let time = 1; time <= 6; time += 1) {
      const { location, tenantId } = await start({ ip });
      expect({ location, tenantId }).toEqual({ location: "/tur?sebab=jatah", tenantId: undefined });
    }
    const { location, tenantId } = await start({ ip, query: "?sebab=jatah" });
    expect(location).toBe("/demo");
    expect(tenantId).toBeDefined();
  });

  it("semua model gagal: sebabnya disebut berbeda", async () => {
    useAi();
    await count(`panggilan-ai:${MODEL}:gagal`, addMinutes(new Date(), -2), 1);
    expect((await start()).location).toBe("/tur?sebab=gangguan");
  });

  it("yang tokonya sudah ada tidak diusir dari tokonya", async () => {
    const { response } = await start();
    useAi();
    await spendAll();
    expect((await start({ cookie: cookieOf(response) })).location).toBe("/demo");
  });

  it("tidak dialihkan ke halaman yang dimatikan", async () => {
    useAi({ FEATURE_TOUR_MODE: false });
    await spendAll();
    expect((await start()).location).toBe("/demo");
  });
});

it("pembersihan yang gagal tidak menghalangi pengunjung baru", async () => {
  vi.mocked(purgeExpiredSandboxes).mockRejectedValueOnce(new Error("gangguan buatan tes"));
  expect((await start()).location).toBe("/demo");
});

it("toko yang kedaluwarsa dihapus beserta seluruh isinya, yang lain tidak tersentuh", async () => {
  const active = await createStore("Masih berlaku");
  const expired = { id: randomUUID() };
  created.push(active, expired);
  const longAgo = new Date("2000-01-01T00:00:00Z");
  await withTenant(expired.id, (tx) =>
    seedDemoStore(tx, { tenantId: expired.id, now: longAgo, expiresAt: addHours(longAgo, 24), invoiceTtlHours: 96 }),
  );

  await start();

  const tables = await owner`
    select c.relname as name from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`;
  for (const { name } of tables) {
    const rows = await owner`select 1 from ${owner(name)} where tenant_id = ${expired.id}`;
    expect(rows, name).toHaveLength(0);
  }
  const remaining = await owner`select id from tenants where id in ${owner([active.id, expired.id])}`;
  expect(remaining.map((tenant) => tenant.id)).toEqual([active.id]);
});
