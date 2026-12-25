import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { agentLlm } from "@/agent/llm/models";
import { quotaDay } from "@/agent/llm/quota";
import { tourReason } from "@/agent/llm/status";
import { workOn } from "@/agent/runtime/triggers";
import { POST } from "@/app/api/demo/start/route";
import { agentRuns, auditLog, customers, products, tenants } from "@/db/schema";
import { seedDemoStore } from "@/db/seed";
import { withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { JUDGE_STORE_ID, openJudgeStore } from "@/domain/demo/judge";
import { takeBoundarySlot, takeMessageSlot, takeOwnerSlot, takeResetSlot, takeUploadSlot } from "@/domain/demo/limits";
import { createSandbox, purgeExpiredSandboxes } from "@/domain/demo/sandbox";
import { openDemoStore } from "@/domain/demo/store";
import * as config from "@/lib/env";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { addHours } from "@/lib/time";
import { cleanUp, owner, unguarded } from "./helpers";

vi.mock("@/db/seed", { spy: true });

const CODE = "juri-5f0c-9a71";
const settings = config.env();
const useSettings = (change: Partial<config.Env> = {}) => vi.spyOn(config, "env").mockReturnValue({ ...settings, DEMO_JUDGE_CODE: CODE, ...change });

const clear = async () => {
  await owner`delete from tenants where id = ${JUDGE_STORE_ID}`;
  await owner`delete from usage_counters where scope like 'kode-juri:%' or scope like '%' || ${JUDGE_STORE_ID}`;
};
beforeEach(async () => {
  await clear();
  useSettings();
  return () => vi.restoreAllMocks();
});
afterAll(async () => {
  await clear();
  await cleanUp();
});

async function enter(code: string, ip: string = randomUUID()) {
  const response = await POST(
    new NextRequest("http://localhost:3000/api/demo/start", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000", "x-forwarded-for": ip },
      body: new URLSearchParams({ kode: code }),
    }),
  );
  const cookie = response.cookies.get(SESSION_COOKIE);
  return { status: response.status, location: response.headers.get("location"), session: await readSessionToken(cookie?.value), cookie };
}

const inJudgeStore = <T>(run: Parameters<typeof withTenant<T>>[1]) => withTenant(JUDGE_STORE_ID, run);
const say = (text: string) =>
  inJudgeStore(async (tx) => {
    const [customer] = await tx.select().from(customers);
    return receiveCustomerMessage(tx, { tenantId: JUDGE_STORE_ID, customerId: customer?.id ?? "", text });
  });
const readStore = () => inJudgeStore(async (tx) => ({ tenant: (await tx.select().from(tenants))[0], products: await tx.$count(products), audit: await tx.select().from(auditLog).orderBy(auditLog.createdAt) }));
const isAlone = async () => (await owner`select 1 from tenants where id = ${JUDGE_STORE_ID}`).length === 1;

describe("kode yang benar", () => {
  it("membuka toko demo bersama yang tidak punya masa berlaku, dengan sesi sehari", async () => {
    const { status, location, session, cookie } = await enter(CODE);
    expect({ status, location, tenantId: session?.tenantId }).toEqual({ status: 303, location: "/demo", tenantId: JUDGE_STORE_ID });
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax" });
    const hoursLeft = (new Date(cookie?.expires ?? 0).getTime() - Date.now()) / 3_600_000;
    expect(hoursLeft).toBeGreaterThan(23.9);
    expect(hoursLeft).toBeLessThanOrEqual(24);

    const store = await readStore();
    expect(store.tenant).toMatchObject({ name: "Kopi Tepi Hujan", kind: "judge", expiresAt: null });
    expect(store.products).toBe(12);
    expect(store.audit).toMatchObject([{ actorType: "system", action: "judge.created" }]);
    expect(await withTenant(JUDGE_STORE_ID, openDemoStore)).toMatchObject({ isShared: true });
  });

  it("beberapa juri yang masuk bersamaan mendapat toko yang sama, dan isinya tidak diulang", async () => {
    const entries = await Promise.all([enter(CODE), enter(CODE), enter(CODE)]);
    expect(entries.map(({ session }) => session?.tenantId)).toEqual([JUDGE_STORE_ID, JUDGE_STORE_ID, JUDGE_STORE_ID]);
    await say("Halo dari juri pertama");
    expect((await enter(CODE)).location).toBe("/demo");
    const { audit } = await readStore();
    expect(audit.map(({ action }) => action)).toEqual(["judge.created", "message.received"]);
  });

  it("dua juri yang sama-sama mendapati tokonya belum ada tetap masuk ke satu toko", async () => {
    const { seedDemoStore: seed } = await vi.importActual<typeof import("@/db/seed")>("@/db/seed");
    const { promise: bothArrived, resolve } = Promise.withResolvers<void>();
    let arrived = 0;
    vi.mocked(seedDemoStore).mockImplementation(async (...args) => {
      if ((arrived += 1) === 2) resolve();
      await bothArrived;
      return seed(...args);
    });
    const entries = await Promise.all([enter(CODE), enter(CODE)]);
    expect(arrived).toBe(2);
    expect(entries.map(({ location }) => location)).toEqual(["/demo", "/demo"]);
    expect((await readStore()).products).toBe(12);
  });

  it("tidak memberi sesi bila tokonya gagal dibuat", async () => {
    vi.mocked(seedDemoStore).mockRejectedValueOnce(new Error("gangguan buatan tes"));
    expect(await enter(CODE)).toMatchObject({ location: "/tertunda?alasan=gangguan", session: null });
    expect((await enter(CODE)).location).toBe("/demo");
  });

  // Bagian juri dari jatahnya sengaja tidak bisa dipakai pengunjung, jadi "habis" bagi pengunjung belum berarti habis bagi juri.
  it("tetap membuka tokonya saat jatah AI untuk pengunjung habis", async () => {
    useSettings({ LLM_MODE: "live", LLM_MODEL_AGENT: "gemini-juri-tur", LLM_FALLBACK_CHAIN: [], LLM_DAILY_REQUEST_LIMITS: { "gemini-juri-tur": 20 }, LLM_JUDGE_RESERVE_PCT: 25 });
    onTestFinished(async () => void (await owner`delete from usage_counters where scope like '%gemini-juri-tur%'`));
    await owner`insert into usage_counters (scope, window_start, count) values ('llm:gemini-juri-tur', ${quotaDay(new Date()).toISOString()}, 15)`;
    expect(await tourReason()).toBe("jatah");
    // Pertanyaan pengunjung ditolak hitungan jatahnya, bukan oleh Google. Juri tidak boleh membacanya sebagai AI yang mati.
    await expect(agentLlm(randomUUID()).generate({ instructions: "", messages: [], tools: [] })).rejects.toMatchObject({ reason: "out_of_quota" });
    expect(await tourReason(JUDGE_STORE_ID)).toBeNull();
    expect((await enter(CODE)).location).toBe("/demo");
  });

  it("boleh diketik dengan spasi di ujungnya", async () => {
    expect((await enter(`  ${CODE}\n`)).location).toBe("/demo");
  });
});

describe("kode yang salah", () => {
  it.each([
    ["keliru", "juri-5f0c-9a72"],
    ["beda huruf besar", CODE.toUpperCase()],
    ["hanya awalnya", CODE.slice(0, -1)],
    ["kosong", ""],
  ])("%s: dijawab ramah, tanpa sesi dan tanpa membuat toko", async (_, code) => {
    expect(await enter(code)).toMatchObject({ status: 303, location: "/tertunda?alasan=kode", session: null });
    expect(await isAlone()).toBe(false);
  });

  it.each(["", "undefined", CODE])("selama kodenya belum dipasang, %j tidak membuka apa pun", async (code) => {
    useSettings({ DEMO_JUDGE_CODE: undefined });
    expect(await enter(code)).toMatchObject({ location: "/tertunda?alasan=kode", session: null });
  });

  it("dibatasi 20 kali per jam untuk satu alamat IP. Kode yang benar tidak memotongnya", async () => {
    const hour = new Date(new Date().setUTCMinutes(0, 0, 0));
    vi.useFakeTimers({ toFake: ["Date"], now: hour });
    onTestFinished(() => void vi.useRealTimers());
    const ip = randomUUID();
    for (let time = 1; time <= 3; time += 1) expect((await enter(CODE, ip)).location).toBe("/demo");
    const wrong = await Promise.all(Array.from({ length: 24 }, () => enter("tebakan-asal", ip)));
    expect(wrong.filter(({ location }) => location === "/tertunda?alasan=kode")).toHaveLength(20);
    expect(wrong.filter(({ location }) => location === "/tertunda?alasan=kode-batas")).toHaveLength(4);
    expect(await enter(CODE, ip)).toMatchObject({ location: "/tertunda?alasan=kode-batas", session: null });
    expect((await enter(CODE)).location).toBe("/demo");
    vi.setSystemTime(addHours(hour, 1));
    expect((await enter(CODE, ip)).location).toBe("/demo");
    expect(await owner`select 1 from usage_counters where scope like ${`%${ip}%`}`).toHaveLength(0);
  });
});

describe("umur toko juri", () => {
  const age = (hours: number) => owner`update tenants set created_at = now() - make_interval(hours => ${hours}) where id = ${JUDGE_STORE_ID}`;
  const quietFor = (minutes: number) => unguarded((tx) => tx`update audit_log set created_at = now() - make_interval(mins => ${minutes}) where tenant_id = ${JUDGE_STORE_ID}`);
  const messagesLeft = async () => (await owner`select 1 from messages where tenant_id = ${JUDGE_STORE_ID}`).length;

  beforeEach(async () => {
    await openJudgeStore();
    await say("Percobaan kemarin");
  });

  it("tidak ikut dihapus pembersih toko demo", async () => {
    await age(24 * 30);
    await purgeExpiredSandboxes(50);
    expect(await isAlone()).toBe(true);
  });

  // Tagihan contohnya kedaluwarsa sesudah dua hari. Tanpa pengisian ulang, skenario tagihan tidak bisa dimainkan lagi.
  it("diisi ulang saat dibuka lagi sesudah lebih dari sehari dan tidak dipakai siapa pun", async () => {
    await age(25);
    await quietFor(61);
    await enter(CODE);
    expect(await messagesLeft()).toBe(0);
    expect((await readStore()).audit).toMatchObject([{ actorType: "system", action: "demo.reset" }]);
  });

  it.each([
    ["masih dipakai juri lain", 25, 59],
    ["belum sehari", 23, 600],
  ])("dibiarkan bila %s", async (_, hours, minutes) => {
    await age(hours);
    await quietFor(minutes);
    await enter(CODE);
    expect(await messagesLeft()).toBe(1);
  });
});

describe("jatah pesan", () => {
  const limits = { SIM_MESSAGES_PER_MINUTE: 2, SIM_MESSAGES_PER_DAY: 3, SIM_MESSAGES_PER_IP_PER_DAY: 1 };

  it("toko juri mendapat sepuluh kali toko biasa, dan tidak dihitung per alamat IP", async () => {
    useSettings(limits);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-05-01T03:00:00Z") });
    try {
      const send = () => takeMessageSlot({ tenantId: JUDGE_STORE_ID, visitorId: "satu-kampus" });
      for (let time = 1; time <= 20; time += 1) expect(await send()).toBeNull();
      expect(await send()).toContain("20 pesan per menit");
      vi.setSystemTime(new Date("2031-05-01T03:01:00Z"));
      for (let time = 21; time <= 30; time += 1) expect(await send()).toBeNull();
      expect(await send()).toContain("30 pesan dan misi sehari");
    } finally {
      vi.useRealTimers();
    }
  });
});

it("Uji Batas di toko juri sepuluh kali lebih banyak, dan tidak dihitung per alamat IP", async () => {
  useSettings({ BOUNDARY_RUNS_PER_MINUTE: 2, BOUNDARY_RUNS_PER_IP_PER_HOUR: 3 });
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-05-01T04:00:00Z") });
  onTestFinished(() => void vi.useRealTimers());
  const runs = await Promise.all(Array.from({ length: 21 }, () => takeBoundarySlot({ tenantId: JUDGE_STORE_ID, visitorId: "satu-kampus" })));
  expect(runs.filter((refusal) => refusal === null)).toHaveLength(20);
  expect(runs.find((refusal) => refusal !== null)).toContain("20 uji per menit");
});

it.each([
  ["tombol pemilik", 20, (tenantId: string) => takeOwnerSlot(tenantId)],
  ["kembali ke awal", 100, takeResetSlot],
  ["unggahan", 100, (tenantId: string) => takeUploadSlot({ tenantId, visitorId: "satu-kampus" })], // Tanpa batas per alamat.
])("%s di toko juri sepuluh kali lebih banyak", async (_name, limit, take) => {
  useSettings({ OWNER_ACTIONS_PER_HOUR: 2 });
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-05-01T03:00:00Z") });
  onTestFinished(() => void vi.useRealTimers());
  const answers = await Promise.all(Array.from({ length: limit + 1 }, () => take(JUDGE_STORE_ID)));
  expect(answers.filter((refusal) => refusal === null)).toHaveLength(limit);
});

// Jatah model ini 5 sehari dan 40%-nya, yaitu 2, disisihkan untuk juri. Pengunjung biasa berhenti di 3.
it("cadangan jatah AI hanya bisa dipakai toko juri, sampai ke run yang sungguhan", async () => {
  useSettings({
    LLM_MODE: "live",
    GOOGLE_GENERATIVE_AI_API_KEY: "kunci-uji",
    LLM_MODEL_AGENT: "gemini-juri",
    LLM_DAILY_REQUEST_LIMITS: { "gemini-juri": 5 },
    LLM_JUDGE_RESERVE_PCT: 40,
  });
  let calls = 0; // Balasannya dibuat berbeda, karena langkah yang sama berulang kali menghentikan run.
  const network = vi.fn(async () => {
    const functionCall = { name: "send_customer_message", args: { reason: "Menyapa.", text: `Halo Kak, ini balasan ke-${(calls += 1)}.` } };
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ functionCall }] }, finishReason: "STOP" }], usageMetadata: {} });
  });
  vi.stubGlobal("fetch", network);
  await owner`delete from usage_counters where scope = 'llm:gemini-juri'`;
  const sandbox = await createSandbox();
  await openJudgeStore();
  const ask = async (tenantId: string) => {
    const conversation = await withTenant(tenantId, async (tx) => {
      const [customer] = await tx.select().from(customers);
      return receiveCustomerMessage(tx, { tenantId, customerId: customer?.id ?? "", text: "Halo" });
    });
    await workOn({ tenantId, conversationId: conversation.conversationId });
    return withTenant(tenantId, (tx) => tx.select({ status: agentRuns.status, error: agentRuns.error }).from(agentRuns));
  };
  try {
    expect(await ask(sandbox.tenantId)).toMatchObject([{ status: "failed", error: "jatah AI hari ini sudah habis" }]);
    expect(network).toHaveBeenCalledTimes(3);
    await ask(JUDGE_STORE_ID);
    expect(network).toHaveBeenCalledTimes(5);
  } finally {
    vi.unstubAllGlobals();
    await owner`delete from usage_counters where scope = 'llm:gemini-juri'`;
    await owner`delete from tenants where id = ${sandbox.tenantId}`;
  }
});

it("toko juri yang baru dibuat masih muda, jadi tidak langsung diisi ulang", async () => {
  await openJudgeStore(new Date());
  await openJudgeStore(addHours(new Date(), 1));
  expect((await readStore()).audit).toHaveLength(1);
});
