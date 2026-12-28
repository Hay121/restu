import { randomUUID } from "node:crypto";
import { like } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { LlmRequest } from "@/agent/llm/client";
import { agentLlm } from "@/agent/llm/models";
import { usageCounters } from "@/db/schema";
import { withoutTenant } from "@/db/tenant";
import { env } from "@/lib/env";
import { cleanUp } from "./helpers";

// Penyedia Google yang sebenarnya, hanya jaringannya yang diganti. Jadi bentuk permintaannya ikut teruji.
const models = ["gemini-uji-a", "gemini-uji-b"];
const config = (limits: number[]) => ({
  ...env(),
  LLM_MODE: "live" as const,
  GOOGLE_GENERATIVE_AI_API_KEY: "kunci-uji",
  LLM_MODEL_AGENT: "gemini-uji-a",
  LLM_FALLBACK_CHAIN: ["gemini-uji-b"],
  LLM_DAILY_REQUEST_LIMITS: Object.fromEntries(models.map((id, index) => [id, limits[index] ?? 0])),
});
const store = randomUUID();
const request: LlmRequest = {
  instructions: "Kamu adalah Restu.",
  messages: [{ role: "user", text: "Halo" }],
  tools: [{ name: "search_products", description: "Cari", inputSchema: { type: "object", properties: { query: { type: "string" } } } }],
};

const answer = (text: string) =>
  Response.json({
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3, totalTokenCount: 15 },
  });
const refusal = (status: number) => Response.json({ error: { code: status, message: "ditolak", status: "X" } }, { status });

const clearCounters = () => withoutTenant((tx) => tx.delete(usageCounters).where(like(usageCounters.scope, "llm:gem%-uji-%")));
const readCounters = async () => {
  const rows = await withoutTenant((tx) => tx.select().from(usageCounters).where(like(usageCounters.scope, "llm:gemini-uji-%")));
  return Object.fromEntries(rows.map(({ scope, count }) => [scope.replace("llm:gemini-uji-", ""), count]));
};
function networkAnswering(reply: (model: string) => Response) {
  const network = vi.fn<typeof fetch>(async (url) => reply(/models\/([^:]+):/.exec(String(url))?.[1] ?? ""));
  vi.stubGlobal("fetch", network);
  return network;
}

beforeEach(async () => {
  await clearCounters();
  return () => vi.unstubAllGlobals();
});
afterAll(async () => {
  await clearCounters();
  await cleanUp();
});

it("memakai model utama dan menghitung satu permintaan", async () => {
  const network = networkAnswering(() => answer("Halo Kak!"));
  const turn = await agentLlm(store, config([5, 5])).generate(request);

  expect(turn).toMatchObject({ text: "Halo Kak!", model: "gemini-uji-a", usage: { inputTokens: 12, outputTokens: 3 } });
  expect(await readCounters()).toEqual({ a: 1 });
  const body = JSON.parse(String(network.mock.calls[0]?.[1]?.body));
  expect(body).toMatchObject({
    systemInstruction: { parts: [{ text: "Kamu adalah Restu." }] },
    contents: [{ role: "user", parts: [{ text: "Halo" }] }],
    generationConfig: { maxOutputTokens: 8_192, thinkingConfig: { thinkingLevel: "minimal" } },
  });
  expect(JSON.stringify(body.tools)).toContain("search_products");
});

// Gemma 4 hanya mengenal "high" dan "minimal", jadi tingkat dari konfigurasi bisa ditolak.
it("tidak mengirim tingkat berpikir ke model selain Gemini", async () => {
  const network = networkAnswering(answer);
  await agentLlm(store, { ...config([]), LLM_MODEL_AGENT: "gemma-uji-a", LLM_FALLBACK_CHAIN: [], LLM_DAILY_REQUEST_LIMITS: { "gemma-uji-a": 5 } }).generate(request);
  expect(JSON.parse(String(network.mock.calls[0]?.[1]?.body)).generationConfig).not.toHaveProperty("thinkingConfig");
});

it("berpindah ke model cadangan bila jatah harian model utama habis", async () => {
  networkAnswering(answer);
  const llm = agentLlm(store, config([1, 5]));
  expect((await llm.generate(request)).model).toBe("gemini-uji-a");
  expect((await llm.generate(request)).model).toBe("gemini-uji-b");
  expect(await readCounters()).toEqual({ a: 1, b: 1 });
});

// Slot dikembalikan hanya bila Google pasti belum melayani permintaannya.
it("mengembalikan jatah yang ditolak karena batas per menit, tetapi tidak untuk gangguan di Google", async () => {
  networkAnswering((model) => refusal(model === "gemini-uji-a" ? 429 : 503));
  await expect(agentLlm(store, config([5, 5])).generate(request)).rejects.toMatchObject({ reason: "busy" });
  expect(await readCounters()).toEqual({ a: 0, b: 1 });
});

it("mengembalikan jatah bila jaringannya putus", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("fetch failed", { cause: new Error("ECONNREFUSED") });
  });
  await expect(agentLlm(store, config([5, 5])).generate(request)).rejects.toMatchObject({ reason: "busy" });
  expect(await readCounters()).toEqual({ a: 0, b: 0 });
});

it("mengembalikan jatah ke hari saat jatah itu diambil, walau harinya sudah berganti", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-09T07:59:59Z") }); // Sedetik lagi tengah malam di Pasifik.
  try {
    networkAnswering(() => {
      vi.setSystemTime(new Date("2030-01-09T08:00:05Z"));
      return refusal(429);
    });
    await expect(agentLlm(store, config([5, 0])).generate(request)).rejects.toMatchObject({ reason: "busy" });
  } finally {
    vi.useRealTimers();
  }
  expect(await readCounters()).toEqual({ a: 0 });
});

// Laptop dan situs berbagi satu jatah di Google, tetapi masing-masing menghitung sendiri. Jadi Google bisa lebih dulu habis.
it("menutup jatah sebuah model sampai besok bila Google menyebut batas hariannya habis", async () => {
  const violations = [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "20" }];
  const network = networkAnswering((model) =>
    model === "gemini-uji-a" ? Response.json({ error: { code: 429, message: "habis", details: [{ violations }] } }, { status: 429 }) : answer("Dari cadangan."),
  );
  const llm = agentLlm(store, config([5, 5]));
  expect((await llm.generate(request)).model).toBe("gemini-uji-b");
  expect((await llm.generate(request)).model).toBe("gemini-uji-b");
  expect(await readCounters()).toEqual({ a: 5, b: 2 });
  expect(network).toHaveBeenCalledTimes(3);
});

it("tidak menunggu bila Google menyebut batas harian semua model habis", async () => {
  networkAnswering(() => Response.json({ error: { code: 429, message: "habis", details: "GenerateRequestsPerDay" } }, { status: 429 }));
  await expect(agentLlm(store, config([5, 5])).generate(request)).rejects.toMatchObject({ reason: "out_of_quota" });
  expect(await readCounters()).toEqual({ a: 5, b: 5 });
});

it.each([404, 403, 400, 500, 503])("galat %i dari model utama tetap dijawab model cadangan", async (status) => {
  networkAnswering((model) => (model === "gemini-uji-a" ? refusal(status) : answer("Dari cadangan.")));
  expect((await agentLlm(store, config([5, 5])).generate(request)).model).toBe("gemini-uji-b");
});

it("berhenti tanpa memanggil siapa pun bila semua jatah habis", async () => {
  const network = networkAnswering(answer);
  await expect(agentLlm(store, config([0, 0])).generate(request)).rejects.toMatchObject({ reason: "out_of_quota" });
  expect(network).not.toHaveBeenCalled();
});
