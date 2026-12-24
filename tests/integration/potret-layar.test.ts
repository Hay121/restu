import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startCustomerRun } from "@/agent/runtime/triggers";
import { POST as resume } from "@/app/api/agent/resume/route";
import { GET as sync } from "@/app/api/sync/route";
import { agentRuns, customers, tenants } from "@/db/schema";
import { readTenant, withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { createSandbox } from "@/domain/demo/sandbox";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { cleanUp } from "./helpers";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));

// Sesuatu yang terjadi tepat sebelum layar membaca pesan yang belum terjawab, yaitu sesudah daftar run dibaca.
const inBetween = vi.hoisted(() => ({ skip: 0, happens: undefined as (() => Promise<unknown>) | undefined }));
vi.mock("@/domain/conversations/queue", async (original) => {
  const queue = await original<typeof import("@/domain/conversations/queue")>();
  const listUnansweredMessages = async (...args: Parameters<typeof queue.listUnansweredMessages>) => {
    if (inBetween.skip-- === 0) await inBetween.happens?.();
    return queue.listUnansweredMessages(...args);
  };
  return { ...queue, listUnansweredMessages };
});

const site = "http://localhost:3000";
const stores: { id: string }[] = [];
let tenantId: string;
let customerId: string;
let conversationId: string;
let headers: Record<string, string>;

beforeEach(async () => {
  tenantId = (await createSandbox()).tenantId;
  stores.push({ id: tenantId });
  await withTenant(tenantId, async (tx) => {
    const [sari] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Sari Wulandari"));
    customerId = sari?.id ?? "";
    conversationId = (await receiveCustomerMessage(tx, { tenantId, customerId, text: "Halo" })).conversationId;
  });
  const session = await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) });
  headers = { cookie: `${SESSION_COOKIE}=${session}`, host: "localhost:3000", origin: site, "content-type": "application/json" };
});
afterAll(() => cleanUp(...stores));

const nameIn = async (tx: Parameters<Parameters<typeof withTenant>[1]>[0]) => (await tx.select({ name: tenants.name }).from(tenants))[0]?.name;

describe("run yang mulai tepat saat layar dibaca", () => {
  it.each([
    ["sinkronisasi", 0, () => sync(new NextRequest(`${site}/api/sync?customer=${customerId}`, { headers }))],
    // Sekali untuk mencari pekerjaan yang menunggu, baru untuk layarnya.
    ["jawaban tombol pemilik", 1, () => resume(new NextRequest(`${site}/api/agent/resume`, { method: "POST", headers, body: JSON.stringify({ customerId }) }))],
  ])("tidak membuat layar berhenti menunggu: %s", async (_name, skip, ask) => {
    Object.assign(inBetween, { skip, happens: () => startCustomerRun(tenantId, conversationId) });
    expect(await (await ask()).json()).toMatchObject({ activity: "working", askAgainMs: 0 });
    expect(await withTenant(tenantId, (tx) => tx.select({ status: agentRuns.status }).from(agentRuns))).toEqual([{ status: "queued" }]);
  });
});

it("potret tidak ikut berubah, dan tidak bisa dipakai menulis", async () => {
  await readTenant(tenantId, async (tx) => {
    const before = await nameIn(tx);
    await withTenant(tenantId, (other) => other.update(tenants).set({ name: "Nama baru" }));
    expect(await nameIn(tx)).toBe(before);
  });
  expect(await readTenant(tenantId, nameIn)).toBe("Nama baru");
  await expect(readTenant(tenantId, (tx) => tx.update(tenants).set({ name: "Lewat potret" }))).rejects.toMatchObject({ cause: { code: "25006" } });
});
