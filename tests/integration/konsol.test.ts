import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readPulse, readShell } from "@/agent/console/shell";
import { LlmUnavailableError } from "@/agent/llm/chain";
import { pauseAgent, release, replyAsOwner, resumeAgent, takeOver } from "@/agent/runtime/control";
import { listConversations } from "@/agent/runtime/conversations";
import { startMission } from "@/agent/runtime/missions";
import { simulateStep } from "@/agent/runtime/simulate";
import { workOn } from "@/agent/runtime/triggers";
import { GET as sync } from "@/app/api/sync/console/route";
import { agentRuns, conversations, tenants } from "@/db/schema";
import { DISCOUNT_SCENARIO } from "@/domain/demo/scenarios";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore, work } from "./agent-helpers";
import { owner } from "./helpers";

const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const { storeId, inStore, say, startRun, readApprovals, propose } = freshStore();
const shell = () => inStore(readShell);
const pulse = () => inStore(readPulse);
const askDiscount = async () => workOn({ tenantId: storeId(), ...(await say(DISCOUNT_SCENARIO.text, "Dimas Aryo")) });
const holdMission = (runId: string, time: string) => owner`update agent_runs set locked_until = now() + ${time}::interval where id = ${runId}`;
// Misi yang berjalan sedang dipegang seorang pekerja.
async function saveMission(status: "running" | "waiting_approval" | "completed") {
  const { runId } = await startMission(storeId(), "Tagih yang belum dibayar.");
  await holdMission(runId, "1 minute");
  if (status !== "running") await inStore((tx) => tx.update(agentRuns).set({ status, lockedUntil: null }).where(eq(agentRuns.id, runId)));
  return runId;
}

describe("kerangka konsol", () => {
  it("menyebut toko, status agen, dan tidak ada yang menunggu di toko baru", async () => {
    expect(await shell()).toMatchObject({
      store: { name: "Kopi Tepi Hujan", ownerName: "Rina" },
      agent: { isPaused: false, blownBecause: null, level: "mandat" },
      pending: [],
      needsYou: [],
    });
  });

  it("membawa kartu yang menunggu, dan pelanggan yang menunggu balasan pemilik", async () => {
    await askDiscount();
    const { conversationId } = await say("Halo, ada orang?");
    await inStore((tx) => tx.update(conversations).set({ status: "human" }).where(eq(conversations.id, conversationId)));
    expect(await shell()).toMatchObject({ pending: [{ customerName: "Dimas Aryo", isQuestion: false }], needsYou: [{ customerName: "Sari Wulandari", awaitsReply: true }] });
  });

  it("usulan Naik Kepercayaan ikut dihitung sebagai kartu yang menunggu", async () => {
    await propose();
    expect(await shell()).toMatchObject({ pending: [{ customerId: null, customerName: null, isQuestion: false, isProposal: true }], needsYou: [] });
  });

  it("selama Restu dijeda, pesan yang belum dijawab menunggu pemilik, kecuali dari pelanggan yang diblokir", async () => {
    await pauseAgent(storeId());
    await say("Halo, ada orang?");
    expect(await shell()).toMatchObject({ agent: { isPaused: true }, needsYou: [{ customerName: "Sari Wulandari", awaitsReply: true }] });
    await owner`update customers set is_blocked = true where tenant_id = ${storeId()}`;
    expect((await shell())?.needsYou).toEqual([]);
    await owner`update customers set is_blocked = false where tenant_id = ${storeId()}`;
    await resumeAgent(storeId());
    expect((await shell())?.needsYou).toEqual([]);
  });

  it("pesan yang gagal dijawab Restu ikut menunggu pemilik", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await work(await startRun("Halimun ada?"), { generate: () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota")) });
    expect(await shell()).toMatchObject({ needsYou: [{ customerName: "Sari Wulandari", awaitsReply: false }] });
  });

  // Tidak ada yang memesan kurirnya sebelum percakapannya dikembalikan, jadi pemilik harus tahu.
  it("pembayaran yang masuk selama percakapannya dipegang pemilik ikut menunggu pemilik", async () => {
    const held = { tenantId: storeId(), conversationId: (await say("Halo", "Bu Ratna")).conversationId };
    const chat = async () => (await inStore((tx) => listConversations(tx)))[0];
    await takeOver(held);
    await replyAsOwner({ ...held, text: "Halo juga", messagesSeen: 1 });
    expect((await shell())?.needsYou).toEqual([]);
    expect(await chat()).toMatchObject({ openTask: null });

    await simulateStep(storeId(), { orderCode: "KTH-1012", step: "pay" });
    expect((await shell())?.needsYou).toEqual([{ customerName: "Bu Ratna", awaitsReply: false }]);
    expect(await chat()).toMatchObject({ activity: "idle", openTask: "Mengurus pembayaran KTH-1012" });

    await release(held);
    expect((await shell())?.needsYou).toEqual([]);
    expect(await chat()).toMatchObject({ activity: "working" });
  });

  it("kosong bila tokonya sudah terhapus", async () => {
    await owner`delete from tenants where id = ${storeId()}`;
    expect(await shell()).toBeNull();
    expect(await pulse()).toBeNull();
  });
});

describe("kabar perubahan", () => {
  it("penandanya sama dengan milik kerangka, dan berganti begitu ada yang berubah", async () => {
    const before = await shell();
    expect((await pulse())?.mark).toBe(before?.mark);
    await say("Halo");
    expect((await pulse())?.mark).not.toBe(before?.mark);
  });

  it("penandanya ikut berganti saat sisa waktu kartu berkurang semenit", async () => {
    await askDiscount();
    const now = Date.now();
    const [first, sameMinute, later] = await inStore((tx) => Promise.all([readPulse(tx, now), readPulse(tx, now), readPulse(tx, now + 61_000)]));
    expect(sameMinute?.mark).toBe(first?.mark);
    expect(later?.mark).not.toBe(first?.mark);
  });

  it("ditanya terus selama agen bekerja, dan sesekali selama tenang atau selama kartu menunggu", async () => {
    expect(await pulse()).toMatchObject({ askAgainMs: 5_000, abandoned: [] });
    await askDiscount();
    expect(await pulse()).toMatchObject({ askAgainMs: 5_000 });
    await say("Halo");
    expect(await pulse()).toMatchObject({ askAgainMs: 0 });
  });

  it.each([["running", 0], ["waiting_approval", 5_000], ["completed", 5_000]] as const)("misi yang %s", async (status, askAgainMs) => {
    await saveMission(status);
    expect(await pulse()).toMatchObject({ askAgainMs });
  });
});

describe("GET /api/sync/console", () => {
  let cookie = "";
  beforeEach(async () => {
    scheduled.mockReset();
    cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
  });
  const ask = (seen: string, by = cookie) => sync(new NextRequest(`http://localhost:3000/api/sync/console?after=${encodeURIComponent(seen)}`, { headers: { cookie: by } }));

  it("menolak yang tanpa sesi, dan yang tokonya sudah terhapus", async () => {
    expect((await ask("", "")).status).toBe(401);
    await owner`delete from tenants where id = ${storeId()}`;
    const response = await ask("");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Toko demomu sudah berakhir. Buat yang baru dari halaman depan." });
  });

  it("langsung menjawab bila tidak ada yang bekerja, tanpa isi toko", async () => {
    const seen = (await pulse())?.mark ?? "";
    expect(await (await ask(seen)).json()).toEqual({ mark: seen, askAgainMs: 5_000 });
  });

  it("menahan jawabannya selama agen bekerja, sampai ada yang berubah", async () => {
    await saveMission("running");
    const seen = (await pulse())?.mark ?? "";
    let isAnswered = false;
    const answer = ask(seen).then(async (response) => {
      isAnswered = true;
      return response.json();
    });
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(isAnswered).toBe(false);
    await say("Halo");
    expect((await answer).mark).not.toBe(seen);
  });

  it("melanjutkan percakapan yang ditinggal pekerjanya", async () => {
    const { conversationId } = await say("Halo");
    await owner`update messages set created_at = now() - interval '1 minute' where conversation_id = ${conversationId}`;
    await ask("");
    expect(scheduled).toHaveBeenCalledOnce();
    await scheduled.mock.calls[0]?.[0]();
    expect(await inStore((tx) => tx.select({ status: agentRuns.status }).from(agentRuns))).toEqual([{ status: "completed" }]);
  });

  it("melanjutkan misi yang ditinggal pekerjanya, tetapi tidak yang masih dipegang", async () => {
    const runId = await saveMission("running");
    const seen = "penanda lama";
    await ask(seen);
    expect(scheduled).not.toHaveBeenCalled();
    await holdMission(runId, "-1 second");
    await ask(seen);
    expect(scheduled).toHaveBeenCalledOnce();
    await scheduled.mock.calls[0]?.[0]();
    expect(await inStore((tx) => tx.select({ status: agentRuns.status }).from(agentRuns))).toEqual([{ status: "completed" }]);
  });

  it("menarik kartu yang waktunya habis", async () => {
    await askDiscount();
    await owner`update approvals set expires_at = now() - interval '1 second' where tenant_id = ${storeId()}`;
    await ask("");
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["expired"]);
  });

  it("tetap menjawab selama agen dijeda", async () => {
    await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
    await say("Halo");
    expect(await (await ask("")).json()).toMatchObject({ askAgainMs: 5_000 });
  });
});
