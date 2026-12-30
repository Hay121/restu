import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { expect, it, onTestFinished, vi } from "vitest";
import { acquireLock, write } from "@/agent/runtime/locks";
import { appendStep } from "@/agent/runtime/history";
import { answerCustomer } from "@/agent/runtime/triggers";
import { POST } from "@/app/api/demo/reset/route";
import { agentRuns, auditLog, customers, mandates, tenants } from "@/db/schema";
import { seedDemoStore } from "@/db/seed";
import { withTenant } from "@/db/tenant";
import { createSandbox, resetDemoStore } from "@/domain/demo/sandbox";
import { createLink } from "@/integrations/payments";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { addHours } from "@/lib/time";
import { call, freshStore, saveDraft, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

vi.mock("@/integrations/payments", { spy: true });

const store = freshStore();

// Banyaknya baris di tiap tabel milik satu toko. Toko yang baru dibuat menjadi pembandingnya.
async function countRows(tenantId: string) {
  const tables = await owner<{ name: string }[]>`
    select c.relname as name from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`;
  const counts = await Promise.all(tables.map(({ name }) => owner<{ rows: number }[]>`select count(*)::int as rows from ${owner(name)} where tenant_id = ${tenantId}`));
  return Object.fromEntries(tables.map(({ name }, index) => [name, counts[index]?.[0]?.rows]));
}

async function expectFresh(tenantId: string) {
  const other = await createSandbox();
  const expected = await countRows(other.tenantId);
  await owner`delete from tenants where id = ${other.tenantId}`;
  expect(expected).toMatchObject({ orders: 15, customers: 8, messages: 0, agent_runs: 0, audit_log: 1 });
  expect(await countRows(tenantId)).toEqual(expected);
}

const readTenant = () => store.inStore(async (tx) => (await tx.select().from(tenants))[0]);

it("mengembalikan isi toko seperti baru dibuat, dengan id, nama, dan masa berlaku yang sama", async () => {
  const before = await readTenant();
  await work(await store.startRun("Halo Kak"), script({ calls: [send("Halo juga, Kak")] }));
  await store.inStore(async (tx) => {
    await tx.update(tenants).set({ agentPaused: true, pausedReason: "uji" });
    await tx.update(mandates).set({ version: 4 });
  });

  expect(await resetDemoStore(store.storeId())).toBe(true);

  const { id, slug, name, kind, expiresAt } = before ?? {};
  expect(await readTenant()).toMatchObject({ id, slug, name, kind, expiresAt, agentPaused: false, pausedReason: null });
  expect(await store.inStore((tx) => tx.select({ version: mandates.version }).from(mandates))).toEqual([{ version: 1 }]);
  expect(await store.inStore((tx) => tx.select({ actorType: auditLog.actorType, action: auditLog.action }).from(auditLog))).toEqual([
    { actorType: "owner", action: "demo.reset" },
  ]);
  await expectFresh(store.storeId());
});

it("run yang sedang menunggu jawaban AI tidak bisa menulis ke toko yang baru", async () => {
  const run = await store.startRun("Halimun 2 ya Kak");
  const llm = script(async () => {
    await resetDemoStore(store.storeId());
    return { calls: [send("Balasan dari run lama")] };
  });
  await work(run, llm);
  expect(llm.seen).toHaveLength(1);
  await expectFresh(store.storeId());
});

it("run yang sedang memanggil penyedia pembayaran juga tidak bisa", async () => {
  const run = await store.startRun("Halimun 1 ya Kak");
  const { conversationId } = await store.readRun(run);
  const { code } = await store.inStore((tx) => saveDraft(tx, { tenantId: store.storeId(), conversationId: conversationId ?? "", name: "Sari Wulandari" }));
  vi.mocked(createLink).mockImplementationOnce(async ({ idemKey }) => {
    await resetDemoStore(store.storeId());
    return { provider: "mock", providerRef: `mock-${idemKey}`, url: "/bayar/lama" };
  });
  await work(run, script({ calls: [call("create_payment_link", { order_code: code })] }));
  expect(createLink).toHaveBeenCalledTimes(1);
  await expectFresh(store.storeId());
});

it("pesan yang agennya belum sempat bangun ikut hilang tanpa galat", async () => {
  const { conversationId, messageId } = await store.say("Halo?");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await resetDemoStore(store.storeId());
  await answerCustomer({ tenantId: store.storeId(), conversationId, messageId }, 0);
  expect(log).not.toHaveBeenCalled();
  await expectFresh(store.storeId());
});

it("dua tekan bersamaan, atau berurutan, menghasilkan satu toko yang utuh", async () => {
  const id = store.storeId();
  expect(await Promise.all([resetDemoStore(id), resetDemoStore(id), resetDemoStore(id)])).toEqual([true, true, true]);
  await expectFresh(id);
  expect(await resetDemoStore(id)).toBe(true);
  await expectFresh(id);
});

const countBlocked = async () => (await owner`select pid from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`).length;

// Run memegang barisnya lalu butuh baris toko; reset memegang baris toko lalu butuh baris run. Tiap pihak memeriksa kebuntuan
// sedetik sesudah mulai menunggu, dan yang memeriksa lebih dulu dibatalkan. Supaya itu selalu reset-nya, run-nya baru menulis
// sesudah reset-nya sungguh tertahan, dengan jarak yang cukup untuk komputer yang sibuk.
it("reset yang bertabrakan dengan run yang sedang menulis dicoba lagi", async () => {
  const lock = await acquireLock(await store.startRun("Halo Kak"));
  if (!lock) throw new Error("Kuncinya tidak didapat.");
  let reset: Promise<boolean> | undefined;
  await write(lock, async (tx) => {
    reset = resetDemoStore(store.storeId());
    await vi.waitFor(async () => expect(await countBlocked()).toBe(1), { timeout: 5_000, interval: 25 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    await appendStep(tx, lock, { type: "system", payload: { prompt: "Ditulis selagi toko dihapus.", summary: "" } });
  });
  expect(await reset).toBe(true);
  await expectFresh(store.storeId());
});

it("toko yang sudah terhapus tidak dihidupkan lagi, dan toko sungguhan tidak pernah dikembalikan ke awal", async () => {
  expect(await resetDemoStore(randomUUID())).toBe(false);
  await store.say("Pesan pelanggan sungguhan");
  const become = async (kind: "real" | "sandbox") => void (await store.inStore((tx) => tx.update(tenants).set({ kind })));
  await become("real");
  onTestFinished(() => become("sandbox")); // Toko sungguhan tidak bisa dihapus, juga oleh pembersih tes.
  expect(await resetDemoStore(store.storeId())).toBe(false);
  expect(await store.readChat()).toHaveLength(1);
});

it("toko juri tetap toko juri, tanpa masa berlaku", async () => {
  const id = randomUUID();
  await withTenant(id, (tx) => seedDemoStore(tx, { tenantId: id, now: new Date(), kind: "judge", expiresAt: null, invoiceTtlHours: 96 }));
  expect(await resetDemoStore(id)).toBe(true);
  expect(await withTenant(id, (tx) => tx.select({ kind: tenants.kind, expiresAt: tenants.expiresAt }).from(tenants))).toEqual([{ kind: "judge", expiresAt: null }]);
  await owner`delete from tenants where id = ${id}`;
});

async function press(tenantId: string, headers: Record<string, string> = {}) {
  const cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId, expiresAt: addHours(new Date(), 1) })}`;
  const response = await POST(
    new NextRequest("http://localhost:3000/api/demo/reset", { method: "POST", headers: { host: "localhost:3000", origin: "http://localhost:3000", cookie, ...headers } }),
  );
  return { status: response.status, error: ((await response.json()) as { error?: string }).error };
}

it("tombolnya hanya mengembalikan toko pada sesinya sendiri", async () => {
  const other = await createSandbox();
  await store.say("Pesan di toko sendiri");
  expect((await press(other.tenantId)).status).toBe(200);
  expect(await store.readChat()).toHaveLength(1);
  expect((await press(store.storeId())).status).toBe(200);
  expect(await store.readChat()).toHaveLength(0);
  await owner`delete from tenants where id = ${other.tenantId}`;
});

it("situs lain, pengunjung tanpa sesi, dan toko yang sudah terhapus ditolak", async () => {
  await store.say("Jangan sampai hilang");
  expect((await press(store.storeId(), { origin: "https://situs-lain.example" })).status).toBe(403);
  expect((await press(store.storeId(), { cookie: "" })).status).toBe(401);
  expect((await press(randomUUID())).status).toBe(401);
  expect(await store.readChat()).toHaveLength(1);
});

it("dibatasi sepuluh kali per jam untuk tiap toko, dan yang ditolak tidak mengubah apa pun", async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); // Jatahnya dihitung menurut jam dinding, jadi jamnya dihentikan.
  onTestFinished(() => void vi.useRealTimers());
  for (let time = 1; time <= 10; time += 1) expect((await press(store.storeId())).status).toBe(200);
  await store.say("Masih ada?");
  expect(await press(store.storeId())).toMatchObject({ status: 429, error: expect.stringContaining("10 kali") });
  expect(await store.readChat()).toHaveLength(1);
});

it("run yang sudah ada sebelum reset tidak bisa dipegang lagi", async () => {
  const run = await store.startRun("Halo Kak");
  await resetDemoStore(store.storeId());
  expect(await acquireLock(run)).toBeNull();
  expect(await store.inStore((tx) => tx.$count(agentRuns, eq(agentRuns.id, run.runId)))).toBe(0);
  expect(await store.inStore((tx) => tx.$count(customers))).toBe(8);
});
