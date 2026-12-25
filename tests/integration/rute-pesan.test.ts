import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as pay } from "@/app/api/demo/simulate/route";
import { POST as send } from "@/app/api/sim/messages/route";
import { GET as sync } from "@/app/api/sync/route";
import { readCursor } from "@/agent/trace/stage";
import { customers, messages, payments, usageCounters } from "@/db/schema";
import { withoutTenant, withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { takeMessageSlot } from "@/domain/demo/limits";
import { createSandbox } from "@/domain/demo/sandbox";
import { env } from "@/lib/env";
import { anonymousVisitorId } from "@/lib/http";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { cleanUp, createStore, owner, type Store } from "./helpers";

// after() hanya ada di dalam server Next.js. Di sini yang diperiksa hanya apakah agen dijadwalkan.
const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const site = "http://localhost:3000";
// Tes lain berjalan bersamaan di basis data yang sama, jadi alamat pengirimnya harus milik tes ini sendiri.
const sender = { "x-forwarded-for": `uji-${randomUUID()}` };
// Lebih kecil dari bawaannya, supaya tidak perlu puluhan pesan ke basis data uji yang bisa jauh letaknya.
vi.stubEnv("SIM_MESSAGES_PER_MINUTE", "3");
vi.stubEnv("SIM_MESSAGES_PER_DAY", "5");
vi.stubEnv("SIM_MESSAGES_PER_IP_PER_DAY", "8");

let store: Store;
let other: Store;
let cookie: string;

beforeAll(async () => {
  store = await createStore("Toko A");
  other = await createStore("Toko B");
  cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: store.id, expiresAt: new Date(Date.now() + 3_600_000) })}`;
});
afterAll(() => cleanUp(store, other));

const message = (body: unknown, headers: Record<string, string> = { origin: site, cookie }) =>
  send(new NextRequest(`${site}/api/sim/messages`, { method: "POST", headers: { host: "localhost:3000", ...sender, ...headers }, body: JSON.stringify(body) }));

describe("mengirim pesan", () => {
  it.each([
    ["asal lain", 403, () => message({}, { origin: "https://jahat.example.com", cookie })],
    ["tanpa sesi", 401, () => message({}, { origin: site })],
    ["pesan kosong", 400, () => message({ customerId: store.customerId, text: "  " })],
    ["pesan terlalu panjang", 400, () => message({ customerId: store.customerId, text: "a".repeat(501) })],
    ["pelanggan toko lain", 404, () => message({ customerId: other.customerId, text: "Halo" })],
  ])("ditolak: %s", async (_case, status, attempt) => {
    const response = await attempt();
    expect(response.status).toBe(status);
    expect((await response.json()).error).toMatch(/\.$/);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("menyimpan pesan, menjawab dengan isi panggung, lalu menjadwalkan agen", async () => {
    const response = await message({ customerId: store.customerId, text: "Halo" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ customerId: store.customerId, activity: "working", askAgainMs: 0, chat: [{ text: "Halo" }] });
    expect(scheduled).toHaveBeenCalledTimes(1);
    const scope = `pesan-ip:${anonymousVisitorId(new Request(site, { headers: sender }))}`; // Jatah alamat IP pengirimnya ikut terpakai.
    expect(await withoutTenant((tx) => tx.$count(usageCounters, eq(usageCounters.scope, scope)))).toBe(1);
  });

  it("dibatasi per menit dan per hari, dan yang ditolak tidak tersimpan", async () => {
    const { SIM_MESSAGES_PER_MINUTE: perMinute, SIM_MESSAGES_PER_DAY: perDay } = env();
    const savedMessages = () => withTenant(store.id, (tx) => tx.$count(messages, eq(messages.sender, "customer")));
    const before = await savedMessages();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-01T00:00:00Z") });
    const answers: string[] = [];
    try {
      for (let minute = 0; answers.length < perDay + 4; minute += 1) {
        vi.setSystemTime(new Date(Date.UTC(2030, 0, 1, 0, minute)));
        const token = await createSessionToken({ tenantId: store.id, expiresAt: new Date(Date.now() + 60_000) });
        for (let index = 0; index <= perMinute && answers.length < perDay + 4; index += 1) {
          const response = await message({ customerId: store.customerId, text: "Halo" }, { origin: site, cookie: `${SESSION_COOKIE}=${token}` });
          answers.push(response.ok ? "diterima" : (await response.json()).error);
        }
      }
    } finally {
      vi.useRealTimers();
    }

    expect(answers.filter((answer) => answer === "diterima")).toHaveLength(perDay);
    expect(answers[perMinute]).toContain("per menit");
    expect(answers.at(-1)).toContain("sehari");
    expect(answers.at(-1)).toContain("sesudah pukul 07.00 WIB"); // Hitungannya berganti tengah malam UTC.
    expect(await savedMessages()).toBe(before + perDay);
  });
});

// Membuat toko baru tidak memberi jatah baru, karena jatah AI-nya dipakai bersama semua pengunjung.
it("satu alamat IP dibatasi per hari, walau tokonya berganti-ganti", async () => {
  const limit = env().SIM_MESSAGES_PER_IP_PER_DAY;
  const [first, second] = [randomUUID(), randomUUID()]; // Dua pengunjung.
  const send = (visitorId: string) => takeMessageSlot({ tenantId: randomUUID(), visitorId });
  const answers: (string | null)[] = [];
  for (let index = 0; index <= limit; index += 1) answers.push(await send(first));

  expect(answers.filter((answer) => answer === null)).toHaveLength(limit);
  expect(answers.at(-1)).toContain("sehari");
  expect(answers.at(-1)).toContain("sesudah pukul 07.00 WIB");
  expect(await send(second)).toBeNull();
});

it("pesan yang ditolak karena alamat IP-nya tidak memotong jatah tokonya", async () => {
  const visitorId = randomUUID();
  const send = (tenantId: string) => takeMessageSlot({ tenantId, visitorId });
  for (let index = 0; index < env().SIM_MESSAGES_PER_IP_PER_DAY; index += 1) await send(randomUUID());
  const tenantId = randomUUID();
  expect(await send(tenantId)).toContain("Jaringan internetmu");

  const [storeDay] = await withoutTenant((tx) => tx.select().from(usageCounters).where(eq(usageCounters.scope, `pesan-harian:${tenantId}`)));
  expect(storeDay?.count).toBe(0);
});

it("sinkronisasi hanya untuk pemilik sesi", async () => {
  const ask = (customer: string, headers: Record<string, string>) => sync(new NextRequest(`${site}/api/sync?customer=${customer}`, { headers }));
  expect((await ask(store.customerId, {})).status).toBe(401);
  expect((await ask("bukan-id", { cookie })).status).toBe(400);
  expect((await ask(other.customerId, { cookie })).status).toBe(404);
  expect(await (await ask(store.customerId, { cookie })).json()).toMatchObject({ customerId: store.customerId });
});

it("sinkronisasi ditahan hanya selama agen bekerja", async () => {
  const session = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: other.id, expiresAt: new Date(Date.now() + 60_000) })}`;
  const say = () => withTenant(other.id, (tx) => receiveCustomerMessage(tx, { tenantId: other.id, customerId: other.customerId, text: "Halo" }));
  const ask = async (after = -1) => {
    const startedAt = Date.now();
    const response = await sync(new NextRequest(`${site}/api/sync?customer=${other.customerId}&after=${after}`, { headers: { cookie: session } }));
    return { cursor: (await response.json()).cursor as number, heldMs: Date.now() - startedAt };
  };
  const idle = await ask();
  expect((await ask(idle.cursor)).heldMs).toBeLessThan(10_000); // Yang ditahan baru dijawab sesudah 20 detik.

  scheduled.mockClear();
  await say();
  const working = await ask();
  setTimeout(() => void say(), 700);
  expect((await ask(working.cursor)).heldMs).toBeGreaterThan(600);
  expect(scheduled).not.toHaveBeenCalled(); // Pesannya baru saja masuk, jadi pekerjanya sendiri yang menjawab.
});

// Pekerja yang mati meninggalkan pesannya. Permintaan berikutnya langsung mengerjakannya, bukan sesudah ditahan 20 detik.
it("sinkronisasi langsung melanjutkan pekerjaan yang ditinggal, dan kabarnya sampai di jawaban yang sama", async () => {
  scheduled.mockClear();
  const { tenantId } = await createSandbox();
  const customerId = await withTenant(tenantId, async (tx) => {
    const [sari] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Sari Wulandari"));
    await receiveCustomerMessage(tx, { tenantId, customerId: sari?.id ?? "", text: "Halo" });
    return sari?.id ?? "";
  });
  await owner`update messages set created_at = now() - interval '1 minute' where tenant_id = ${tenantId}`;
  const session = `${SESSION_COOKIE}=${await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) })}`;
  const ask = async (after: number) =>
    (await sync(new NextRequest(`${site}/api/sync?customer=${customerId}&after=${after}`, { headers: { cookie: session } }))).json();

  try {
    const { cursor } = await withTenant(tenantId, async (tx) => ({ cursor: await readCursor(tx) }));
    expect((await ask(cursor)).cursor).toBeGreaterThan(cursor);
    expect(scheduled).toHaveBeenCalledTimes(1);
    await scheduled.mock.calls[0]?.[0](); // Servernya menunggu pekerjaan ini selesai sebelum berhenti.
    expect(await ask(-1)).toMatchObject({ activity: "idle", askAgainMs: null, runs: [{ status: "completed" }] });
  } finally {
    await owner`delete from tenants where id = ${tenantId}`;
  }
});

it.each([
  ["bukan formulir", "ref=x", { "content-type": "application/json" }],
  ["tanpa kode tagihan", new FormData(), {}],
])("tombol bayar menolak isian yang salah: %s", async (_case, body, type) => {
  const headers = { host: "localhost:3000", origin: site, cookie, ...type };
  const response = await pay(new NextRequest(`${site}/api/demo/simulate`, { method: "POST", headers, body }));
  expect(response.status).toBe(400);
});

it("tombol bayar melunasi tagihan hanya untuk pemilik sesi, dan hanya dari situs sendiri", async () => {
  const { tenantId } = await createSandbox();
  const session = `${SESSION_COOKIE}=${await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) })}`;
  const bills = () => withTenant(tenantId, (tx) => tx.select().from(payments).orderBy(payments.createdAt));
  const ref = (await bills()).find(({ status }) => status === "pending")?.providerRef ?? "";
  const payFrom = async (origin: string, by: string) => {
    const body = new FormData();
    body.set("ref", ref);
    const headers = { host: "localhost:3000", origin, cookie: by };
    const response = await pay(new NextRequest(`${site}/api/demo/simulate`, { method: "POST", headers, body }));
    return [response.status, (await bills()).find((bill) => bill.providerRef === ref)?.status];
  };

  try {
    expect(await payFrom("https://jahat.example.com", session)).toEqual([403, "pending"]);
    expect(await payFrom(site, "")).toEqual([303, "pending"]);
    expect(await payFrom(site, cookie)).toEqual([303, "pending"]); // Sesi toko lain.
    expect(await payFrom(site, session)).toEqual([303, "paid"]);
  } finally {
    await owner`delete from tenants where id = ${tenantId}`;
  }
});
