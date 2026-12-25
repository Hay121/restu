import { setTimeout } from "node:timers/promises";
import { createGoogle } from "@ai-sdk/google";
import { agentModels, env, visionModels, type Env } from "../../lib/env.ts";
import { fillSlots, returnSlot, takeSlot } from "../../lib/ratelimit.ts";
import { callModel, isUnserved, reasonOf } from "./ai-sdk.ts";
import { chain, type ChainModel } from "./chain.ts";
import type { LlmClient } from "./client.ts";
import { demoScript } from "./demo-script.ts";
import { dailyLimit, quotaSlot } from "./quota.ts";
import { recorded } from "./status.ts";

// Model yang dipakai agen di satu toko. Semuanya dari environment variable, jadi bisa diganti setelah kode dibekukan.
export function agentLlm(tenantId: string, config: Env = env()): LlmClient {
  return config.LLM_MODE === "fake" ? paced(demoScript, config.LLM_FAKE_TURN_MS) : liveLlm(agentModels(config), tenantId, config);
}

// Untuk membaca gambar (vision.ts). Model khususnya dulu, lalu model agennya.
export const visionLlm = (tenantId: string, config: Env = env()) => liveLlm(visionModels(config), tenantId, config);

function liveLlm(ids: string[], tenantId: string, config: Env): LlmClient {
  const google = createGoogle({ apiKey: config.GOOGLE_GENERATIVE_AI_API_KEY });
  const models = ids.map(
    (id): ChainModel => ({
      id,
      takeQuota: () => takeSlot({ ...quotaSlot(id), limit: dailyLimit(id, config, tenantId) }),
      async call(request, signal) {
        const slot = quotaSlot(id); // Jawabannya bisa datang sesudah harinya berganti.
        try {
          // Model Gemma juga bisa dipakai, tetapi tidak mengenal tingkat low dan medium.
          const reasoning = id.startsWith("gemini-") ? config.LLM_THINKING_LEVEL : undefined;
          return await callModel(google(id), request, { reasoning, signal });
        } catch (error) {
          // Tanpa ini, beberapa pengunjung bersamaan yang kena batas per menit ikut menghabiskan jatah seharian.
          if (isUnserved(error)) await returnSlot(slot);
          // Laptop dan situs berbagi jatah Google tetapi menghitung sendiri-sendiri, jadi Google bisa lebih dulu menyebutnya
          // habis. Hitungannya ditutup, supaya model ini dilewati sampai besok dan halaman status menulis yang sebenarnya.
          if (reasonOf(error) === "out_of_quota") await fillSlots({ ...slot, limit: config.LLM_DAILY_REQUEST_LIMITS[id] ?? 0 });
          throw error;
        }
      },
    }),
  );
  return recorded(chain(models, { attemptMs: config.LLM_TIMEOUT_SECONDS * 1_000 }), config);
}

// Naskah menjawab seketika. Jedanya membuat tiap langkah sempat terlihat, dan tombol Jeda sempat ditekan selagi agen bekerja.
const paced = (llm: LlmClient, turnMs: number): LlmClient => ({
  async generate(request) {
    await setTimeout(turnMs);
    return llm.generate(request);
  },
});
