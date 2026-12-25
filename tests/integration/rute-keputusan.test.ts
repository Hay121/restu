import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMandate } from "@/agent/mandate/view";
import { POST as decideRoute } from "@/app/api/approvals/[id]/decide/route";
import { GET as syncRoute } from "@/app/api/sync/route";
import { customers, tenants } from "@/db/schema";
import { createSandbox } from "@/domain/demo/sandbox";
import { listNotes } from "@/domain/notes/owner-notes";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { call, freshStore, script, work } from "./agent-helpers";
import { owner } from "./helpers";

// after() hanya ada di dalam server Next.js. Di sini yang diperiksa hanya apakah agen dijadwalkan melanjutkan.
const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const site = "http://localhost:3000";
const { inStore, say, startRun, setMandate, readApprovals, readRun, readChat, propose } = freshStore();
let dimas = "";
let approvalId = "";
let runId = "";
let cookie = "";

const cookieFor = async (tenantId: string) =>
  `${SESSION_COOKIE}=${await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) })}`;

// Dimas minta drafnya disimpan di tingkat Dampingi, jadi pemilik ditanya dulu.
beforeEach(async () => {
  scheduled.mockClear();
  await setMandate({ autonomy_level: "dampingi" });
  const run = await startRun("Halimun 1", "Dimas Aryo");
  await work(run, script({ calls: [call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] })] }));
  [{ id: dimas } = { id: "" }] = await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Dimas Aryo")));
  approvalId = (await readApprovals())[0]?.id ?? "";
  runId = run.runId;
  cookie = await cookieFor(run.tenantId);
});

const approve = { kind: "approve", messagesSeen: 0 };
function decide(decision: unknown, { id = approvalId, customerId = dimas, origin = site, by = cookie } = {}) {
  const headers = { host: "localhost:3000", origin, cookie: by };
  const body = JSON.stringify({ customerId, decision });
  return decideRoute(new NextRequest(`${site}/api/approvals/${id}/decide`, { method: "POST", headers, body }), { params: Promise.resolve({ id }) });
}
const sync = async (after = -1) =>
  (await syncRoute(new NextRequest(`${site}/api/sync?customer=${dimas}&after=${after}`, { headers: { cookie } }))).json();

describe("keputusan yang tidak diterima", () => {
  it.each([
    ["dari situs lain", 403, () => decide(approve, { origin: "https://jahat.example.com" })],
    ["tanpa sesi", 401, () => decide(approve, { by: "" })],
    ["tanpa menyebut pesan yang sudah dibaca", 400, () => decide({ kind: "approve" })],
    ["catatan terlalu panjang", 400, () => decide({ kind: "reject", note: "a".repeat(201) })],
    ["minta alasannya disimpan, padahal kosong", 400, () => decide({ kind: "reject", note: " ", saveAsNote: true })],
    ["jenis yang tidak dikenal", 400, () => decide({ kind: "setujui semua" })],
    ["id kartu yang bukan id", 400, () => decide(approve, { id: "semua" })],
    ["kartu yang tidak ada", 409, () => decide(approve, { id: randomUUID() })],
    ["pelanggan yang tidak ada", 404, () => decide(approve, { customerId: randomUUID() })],
    ["ubahan pada kartu tanpa isian", 409, () => decide({ ...approve, value: 5 })],
  ])("%s", async (_case, status, attempt) => {
    const response = await attempt();
    expect(response.status).toBe(status);
    expect((await response.json()).error).toMatch(/\.$/);
    expect((await readApprovals())[0]?.status).toBe("pending");
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("dari pemilik toko lain", async () => {
    const { tenantId } = await createSandbox();
    try {
      const by = await cookieFor(tenantId);
      const [stranger] = await owner`select id from customers where tenant_id = ${tenantId} limit 1`;
      expect((await decide(approve, { by })).status).toBe(404); // Pelanggan yang dibuka bukan miliknya.
      expect((await decide(approve, { by, customerId: stranger?.id })).status).toBe(409); // Begitu juga kartunya.
      expect((await readApprovals())[0]?.status).toBe("pending");
    } finally {
      await owner`delete from tenants where id = ${tenantId}`;
    }
  });
});

it("menyimpan keputusan, menjawab dengan isi panggung, lalu agen melanjutkan", async () => {
  const response = await decide(approve);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ customerId: dimas, activity: "working", askAgainMs: 0, approvals: [{ status: "approved", outcome: null }] });
  expect(scheduled).toHaveBeenCalledTimes(1);

  await scheduled.mock.calls[0]?.[0]();
  expect((await readRun({ tenantId: "", runId })).status).toBe("completed");
  expect(await sync()).toMatchObject({ activity: "idle", approvals: [{ status: "approved", outcome: { isDone: true } }] });
});

it("dua keputusan yang datang bersamaan: hanya satu yang diterima", async () => {
  const answers = await Promise.all([decide(approve), decide({ kind: "reject" })]);
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(scheduled).toHaveBeenCalledTimes(1);
});

it("persetujuan ditahan bila pelanggan menulis lagi dan pesannya belum tampil di layar pemilik", async () => {
  await say("Eh, tidak jadi", "Dimas Aryo");
  const early = await decide(approve);
  expect(early.status).toBe(409);
  expect((await early.json()).error).toContain("menulis lagi");
  expect((await readApprovals())[0]?.status).toBe("pending");
  expect((await decide({ ...approve, messagesSeen: 1 })).status).toBe(200);
});

it("menolak tidak perlu menunggu pesan susulannya dibaca", async () => {
  await say("Eh, tidak jadi", "Dimas Aryo");
  expect((await decide({ kind: "reject", note: "Belum bisa sekarang" })).status).toBe(200);
  expect((await readApprovals())[0]).toMatchObject({ status: "rejected", decisionNote: "Belum bisa sekarang" });
});

describe("usulan Naik Kepercayaan", () => {
  const settings = async () => (await inStore((tx) => readMandate(tx))).settings.discount;
  const proposalId = async () => {
    await propose();
    return (await readApprovals()).find(({ kind }) => kind === "mandate_change")?.id;
  };

  it("diputuskan lewat rute yang sama, langsung berlaku, dan tidak membangunkan agen", async () => {
    const id = await proposalId();
    const response = await decide(approve, { id });
    expect(response.status).toBe(200);
    expect((await response.json()).approvals).toContainEqual(expect.objectContaining({ id, status: "approved" }));
    expect(await settings()).toEqual({ auto_max_pct: 20, hard_max_pct: 30 });
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("yang tidak cocok lagi dijawab dengan penjelasannya", async () => {
    const id = await proposalId();
    await setMandate({ discount: { auto_max_pct: 5, hard_max_pct: 30 } });
    const response = await decide(approve, { id });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("Diskon otomatis sekarang 5%, bukan 10% seperti di kartu ini, jadi usulannya tidak diterapkan. Tolak saja kartunya.");
    expect(await settings()).toEqual({ auto_max_pct: 5, hard_max_pct: 30 });
  });
});

it("alasan yang diminta disimpan sampai ke Catatan Pemilik", async () => {
  expect((await decide({ kind: "reject", note: "Stok menipis", saveAsNote: true })).status).toBe(200);
  expect(await inStore(listNotes)).toMatchObject([{ text: "Stok menipis", source: "rejection", about: "Buat atau ubah draf pesanan" }]);
});

it("sinkronisasi tidak ditahan selama hanya kartu yang menunggu", async () => {
  const { cursor } = await sync();
  const startedAt = Date.now();
  expect(await sync(cursor)).toMatchObject({ cursor, activity: "waiting", askAgainMs: 5_000 });
  expect(Date.now() - startedAt).toBeLessThan(5_000); // Yang ditahan baru dijawab sesudah 20 detik.
});

it("kartu yang lewat waktunya ditutup begitu ada yang melihat, dan pelanggannya dikabari", async () => {
  await owner`update approvals set expires_at = now() - interval '1 second' where id = ${approvalId}`;
  expect(await sync()).toMatchObject({ activity: "stuck", askAgainMs: null, approvals: [{ status: "expired" }], runs: [{ status: "cancelled" }], stuckRun: { status: "cancelled" } });
  expect((await readChat()).at(-1)).toMatchObject({ sender: "system", body: expect.stringContaining("belum sempat menjawab") });
  expect((await decide(approve)).status).toBe(409);
});

it("pesan yang terlewat di percakapan lain ikut dikerjakan, paling banyak tiga sekaligus", async () => {
  await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
  for (const name of ["Mbak Intan", "Bu Ratna", "Yoga Pratama", "Lia Kusuma"]) await say("Halo", name);
  await owner`update messages set created_at = now() - interval '1 minute' where body = 'Halo'`;
  await inStore((tx) => tx.update(tenants).set({ agentPaused: false }));
  await sync();
  await scheduled.mock.calls[0]?.[0]();
  expect((await readChat()).filter(({ body, runId: taken }) => body === "Halo" && taken !== null)).toHaveLength(3);
});
