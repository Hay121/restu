import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkHealth } from "@/agent/health";
import { agentLlm } from "@/agent/llm/models";
import { quotaDay } from "@/agent/llm/quota";
import { GET } from "@/app/api/health/route";
import { canBypassRls } from "@/db/health";
import { withoutTenant } from "@/db/tenant";
import { JUDGE_STORE_ID } from "@/domain/demo/judge";
import * as config from "@/lib/env";
import { takeSlot } from "@/lib/ratelimit";
import { addHours, addMinutes } from "@/lib/time";
import { cleanUp, owner } from "./helpers";

vi.mock("@/db/health", { spy: true });
vi.mock("@/lib/ratelimit", { spy: true });

const settings = config.env();
const SECRETS = {
  GOOGLE_GENERATIVE_AI_API_KEY: "kunci-google-rahasia",
  XENDIT_SECRET_KEY: "kunci-xendit-rahasia",
  XENDIT_WEBHOOK_TOKEN: "token-xendit-rahasia",
  BITESHIP_API_KEY: "kunci-biteship-rahasia",
  BITESHIP_WEBHOOK_SECRET: "webhook-biteship-rahasia",
  DEMO_JUDGE_CODE: "kode-juri-rahasia",
};
const live = {
  ...settings,
  ...SECRETS,
  LLM_MODE: "live" as const,
  LLM_MODEL_AGENT: "gemini-sehat-a",
  LLM_FALLBACK_CHAIN: ["gemini-sehat-b"],
  LLM_DAILY_REQUEST_LIMITS: { "gemini-sehat-a": 8, "gemini-sehat-b": 4 },
  LLM_JUDGE_RESERVE_PCT: 25,
};
const useSettings = (change: Partial<config.Env> = {}) => vi.spyOn(config, "env").mockReturnValue({ ...live, ...change });

const clear = () => owner`delete from usage_counters where scope like 'panggilan-ai:gemini-sehat-%' or scope like 'llm:gemini-sehat-%'`;
beforeEach(async () => {
  await clear();
  return () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  };
});
afterAll(async () => {
  await clear();
  await cleanUp();
});

const now = new Date();
const answer = Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "Halo!" }] }, finishReason: "STOP" }], usageMetadata: {} });
const call = (tenantId: string, reply: () => Response) => {
  vi.stubGlobal("fetch", async () => reply());
  return agentLlm(tenantId).generate({ instructions: "", messages: [{ role: "user", text: "Halo" }], tools: [] });
};
const refusal = () => Response.json({ error: { code: 503, message: "overloaded, https://alamat-penyedia.example", status: "X" } }, { status: 503 });
const note = (outcome: "berhasil" | "gagal", at: Date) => owner`insert into usage_counters (scope, window_start, count) values (${`panggilan-ai:gemini-sehat-a:${outcome}`}, ${at.toISOString()}, 1)`;
const use = (model: string, count: number) => owner`insert into usage_counters (scope, window_start, count) values (${`llm:${model}`}, ${quotaDay(now).toISOString()}, ${count})`;
const readLlm = async () => (await checkHealth(now)).checks.llm;

describe("yang membuat aplikasi tidak bisa dipakai", () => {
  it("menjawab 200 bila basis data hidup dan perannya tidak bisa melewati RLS", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", checks: { database: "ok", isolation: "ok", llm: "tanpa AI", payments: "simulasi", shipping: "simulasi" } });
  });

  it.each([
    ["basis data tidak menjawab", () => Promise.reject(new Error("mati, buatan tes")), { database: "gagal", isolation: "tidak diketahui", llm: "tidak diketahui" }],
    ["perannya bisa melewati RLS", () => Promise.resolve(true), { database: "ok", isolation: "gagal" }],
  ])("menjawab 503 bila %s", async (_, answerOf, checks) => {
    vi.mocked(canBypassRls).mockImplementationOnce(answerOf);
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ status: "gangguan", checks });
  });

  it("mengenali peran yang bisa melewati RLS", async () => {
    expect(await withoutTenant(canBypassRls)).toBe(false);
    expect(await drizzle({ client: owner }).transaction(canBypassRls)).toBe(true);
  });
});

describe("model AI, tanpa memanggilnya", () => {
  it("panggilan yang berhasil dan yang gagal ikut tercatat, dan AI yang mati tidak membuat jawabannya 503", async () => {
    useSettings();
    expect(await readLlm()).toBe("belum dicoba");

    await expect(call(JUDGE_STORE_ID, refusal)).rejects.toThrow();
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "terbatas", checks: { database: "ok", llm: "gangguan" }, llm: { lastAnswerAt: null } });

    await call(JUDGE_STORE_ID, () => answer.clone());
    const health = await checkHealth();
    expect(health).toMatchObject({ status: "ok", checks: { llm: "ok" } });
    expect(Date.now() - new Date(health.llm.lastAnswerAt ?? 0).getTime()).toBeLessThan(60_000 + 5_000);
  });

  it.each([
    ["gagal baru saja, sebelumnya berhasil", 1, 2, "gangguan"],
    ["berhasil sesudah gagal", 2, 1, "ok"],
    ["berhasil dan gagal di menit yang sama", 1, 1, "ok"],
    ["gagal 14 menit lalu", 14, 90, "gangguan"],
    ["kegagalan terakhir sudah lebih dari 15 menit", 16, 90, "ok"],
    ["kegagalan lama tanpa pernah berhasil", 16, null, "belum dicoba"],
  ])("%s", async (_, failedMinutesAgo, answeredMinutesAgo, expected) => {
    useSettings();
    await note("gagal", addMinutes(now, -failedMinutesAgo));
    if (answeredMinutesAgo) await note("berhasil", addMinutes(now, -answeredMinutesAgo));
    expect(await readLlm()).toBe(expected);
  });

  // Tiga perempat dari 8 dan 4, yaitu 6 dan 3, untuk pengunjung. Sisanya untuk toko juri.
  it("jatahnya habis bila semua model sudah mencapai bagian untuk pengunjung", async () => {
    useSettings();
    await note("berhasil", now);
    await use("gemini-sehat-a", 6);
    await use("gemini-sehat-b", 2);
    expect(await checkHealth(now)).toMatchObject({ status: "ok", checks: { llm: "ok" }, llm: { quotaUsedPct: 88 } }); // 8 dari 9.

    await owner`update usage_counters set count = 3 where scope = 'llm:gemini-sehat-b'`;
    expect(await checkHealth(now)).toMatchObject({ status: "terbatas", checks: { llm: "jatah habis" }, llm: { quotaUsedPct: 100 } });
    expect((await checkHealth(addHours(now, 24))).checks.llm).toBe("ok");
  });

  it("tanpa jatah sama sekali untuk pengunjung juga disebut habis", async () => {
    useSettings({ LLM_JUDGE_RESERVE_PCT: 100 });
    expect(await checkHealth(now)).toMatchObject({ status: "terbatas", checks: { llm: "jatah habis" }, llm: { quotaUsedPct: 100 } });
  });

  it("cadangan satu model yang dipakai juri tidak dianggap memakan jatah pengunjung di model lain", async () => {
    useSettings();
    await use("gemini-sehat-a", 8); // Semuanya, termasuk 2 milik juri.
    await use("gemini-sehat-b", 1);
    expect(await checkHealth(now)).toMatchObject({ status: "ok", llm: { quotaUsedPct: 77 } }); // 6 + 1 dari 9.
  });

  it("catatan yang gagal ditulis tidak menggagalkan jawaban AI", async () => {
    useSettings();
    vi.mocked(takeSlot).mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("buatan tes")); // Jatahnya, lalu catatannya.
    expect((await call(JUDGE_STORE_ID, () => answer.clone())).text).toBe("Halo!");
    expect(await readLlm()).toBe("belum dicoba");
  });
});

describe("isi jawabannya", () => {
  it("menyebut integrasi yang nyata, dan tidak memuat rahasia, alamat, atau galat mentah", async () => {
    useSettings({ PAYMENT_PROVIDER: "xendit", SHIPPING_PROVIDER: "biteship" });
    await expect(call(JUDGE_STORE_ID, refusal)).rejects.toThrow();
    const text = await (await GET()).text();
    expect(JSON.parse(text)).toMatchObject({ checks: { payments: "nyata", shipping: "nyata" } });
    for (const leak of [...Object.values(SECRETS), "http", "postgres", "overloaded", "gemini"]) expect(text).not.toContain(leak);
  });

  it("boleh disimpan perantara paling lama semenit, supaya kunjungan yang ramai tidak membebani basis data", async () => {
    expect((await GET()).headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60");
  });
});
