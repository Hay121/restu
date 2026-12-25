import { setTimeout } from "node:timers/promises";
import { createGoogle } from "@ai-sdk/google";
import { JUDGE_STORE_ID } from "../../domain/demo/judge.ts";
import { agentModels, env, type Env } from "../../lib/env.ts";
import { returnSlot, takeSlot } from "../../lib/ratelimit.ts";
import { callModel, isUnserved } from "./ai-sdk.ts";
import { chain, type ChainModel } from "./chain.ts";
import type { LlmClient } from "./client.ts";
import { demoScript } from "./demo-script.ts";

const DAY_SECONDS = 86_400;

// Model yang dipakai agen di satu toko. Semuanya dari environment variable, jadi bisa diganti setelah kode dibekukan.
export function agentLlm(tenantId: string, config: Env = env()): LlmClient {
  if (config.LLM_MODE === "fake") return paced(demoScript, config.LLM_FAKE_TURN_MS);

  // Hitungannya satu untuk semua toko. Selain toko juri berhenti lebih awal, jadi sisanya selalu ada untuk juri.
  const reservedPct = config.DEMO_JUDGE_CODE && tenantId !== JUDGE_STORE_ID ? config.LLM_JUDGE_RESERVE_PCT : 0;
  const limitOf = (id: string) => Math.floor(((config.LLM_DAILY_REQUEST_LIMITS[id] ?? 0) * (100 - reservedPct)) / 100);

  const google = createGoogle({ apiKey: config.GOOGLE_GENERATIVE_AI_API_KEY });
  const models = agentModels(config).map((id): ChainModel => {
    const slotNow = () => ({ scope: `llm:${id}`, windowSeconds: DAY_SECONDS, now: quotaDay(new Date()) });
    return {
      id,
      takeQuota: () => takeSlot({ ...slotNow(), limit: limitOf(id) }),
      async call(request, signal) {
        const slot = slotNow(); // Jawabannya bisa datang sesudah harinya berganti.
        try {
          // Model Gemma juga bisa dipakai, tetapi tidak mengenal tingkat low dan medium.
          const reasoning = id.startsWith("gemini-") ? config.LLM_THINKING_LEVEL : undefined;
          return await callModel(google(id), request, { reasoning, signal });
        } catch (error) {
          // Tanpa ini, beberapa pengunjung bersamaan yang kena batas per menit ikut menghabiskan jatah seharian.
          if (isUnserved(error)) await returnSlot(slot);
          throw error;
        }
      },
    };
  });
  return chain(models, { attemptMs: config.LLM_TIMEOUT_SECONDS * 1_000 });
}

// Naskah menjawab seketika. Jedanya membuat tiap langkah sempat terlihat, dan tombol Jeda sempat ditekan selagi agen bekerja.
const paced = (llm: LlmClient, turnMs: number): LlmClient => ({
  async generate(request) {
    await setTimeout(turnMs);
    return llm.generate(request);
  },
});

const pacificDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" });

// Kuota harian Google berganti tengah malam waktu Pasifik (14.00 atau 15.00 WIB). Hasilnya tanggal di sana,
// ditulis sebagai tengah malam UTC supaya satu hari Pasifik selalu jatuh di satu hitungan.
export const quotaDay = (now: Date) => new Date(pacificDate.format(now));
