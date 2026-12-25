import { and, eq, inArray, max } from "drizzle-orm";
import { usageCounters } from "../../db/schema.ts";
import { withoutTenant, type Tx } from "../../db/tenant.ts";
import { agentModels, env, type Env } from "../../lib/env.ts";
import { logError } from "../../lib/logger.ts";
import { takeSlot } from "../../lib/ratelimit.ts";
import { addMinutes } from "../../lib/time.ts";
import { LlmUnavailableError } from "./chain.ts";
import type { LlmClient } from "./client.ts";
import { dailyLimit, quotaDay, quotaScope } from "./quota.ts";

export type LlmStatus = {
  state: "ok" | "gangguan" | "jatah habis" | "belum dicoba" | "tanpa AI";
  lastAnswerAt: Date | null;
  quotaUsedPct: number;
};

const FAILURE_COUNTS_MINUTES = 15;

// Dipisah menurut model utamanya, jadi sesudah modelnya diganti, kegagalan model lama tidak ikut terbaca.
const scopeOf = (outcome: "berhasil" | "gagal", config: Env) => `panggilan-ai:${config.LLM_MODEL_AGENT}:${outcome}`;

// Mencatat menit terakhir AI menjawab dan menit terakhir ia gagal. Halaman status membacanya, jadi keadaan AI diketahui
// tanpa memanggilnya. Memanggil AI tiap kali diperiksa akan menghabiskan jatah gratisnya. Permintaan yang ditolak karena
// jatah pengunjung habis tidak dicatat: AI-nya tidak dipanggil, dan bagi juri jatahnya masih ada.
export const recorded = (llm: LlmClient, config: Env): LlmClient => ({
  async generate(request) {
    try {
      const turn = await llm.generate(request);
      await note(scopeOf("berhasil", config));
      return turn;
    } catch (error) {
      if (!(error instanceof LlmUnavailableError) || error.wasCalled) await note(scopeOf("gagal", config));
      throw error;
    }
  },
});

// Satu baris per menit sudah cukup. Catatan yang gagal ditulis tidak boleh menggagalkan jawabannya.
const note = (scope: string) =>
  takeSlot({ scope, limit: 1, windowSeconds: 60, now: new Date() }).catch((error) => logError("keadaan AI tidak tercatat", {}, error));

// Kegagalan yang lama tidak dihitung, karena gangguan di Google biasanya sudah lewat. Kalau ternyata belum, panggilan
// berikutnya mencatatnya lagi. Jatahnya dihitung untuk pengunjung biasa, kecuali tokonya disebut.
export async function readLlmStatus(tx: Tx, config: Env, now: Date, tenantId?: string): Promise<LlmStatus> {
  if (config.LLM_MODE === "fake") return { state: "tanpa AI", lastAnswerAt: null, quotaUsedPct: 0 };

  const { scope, windowStart, count } = usageCounters;
  const outcomes = [scopeOf("berhasil", config), scopeOf("gagal", config)];
  const calls = await tx.select({ scope, at: max(windowStart) }).from(usageCounters).where(inArray(scope, outcomes)).groupBy(scope);
  const [answeredAt = null, failedAt = null] = outcomes.map((outcome) => calls.find((call) => call.scope === outcome)?.at);

  const models = agentModels(config).map((id) => ({ scope: quotaScope(id), limit: dailyLimit(id, config, tenantId) }));
  const today = await tx.select({ scope, count }).from(usageCounters).where(and(eq(windowStart, quotaDay(now)), inArray(scope, models.map((model) => model.scope))));
  const used = models.map((model) => Math.min(model.limit, today.find((row) => row.scope === model.scope)?.count ?? 0));
  const total = models.reduce((sum, { limit }) => sum + limit, 0);
  const usedTotal = used.reduce((sum, value) => sum + value, 0);

  const isFailing = failedAt !== null && failedAt > addMinutes(now, -FAILURE_COUNTS_MINUTES) && (!answeredAt || failedAt > answeredAt);
  const state = usedTotal >= total ? "jatah habis" : isFailing ? "gangguan" : answeredAt ? "ok" : "belum dicoba";
  return { state, lastAnswerAt: answeredAt, quotaUsedPct: total ? Math.floor((usedTotal / total) * 100) : 100 };
}

export type TourReason = "jatah" | "gangguan";

// Kapan tayangan ulang lebih berguna daripada toko demo (PRD §5.11): jatah hari ini habis, atau AI-nya baru saja gagal.
export async function tourReason(tenantId?: string): Promise<TourReason | null> {
  const config = env();
  if (!config.FEATURE_TOUR_MODE || config.LLM_MODE === "fake") return null;
  const { state } = await withoutTenant((tx) => readLlmStatus(tx, config, new Date(), tenantId));
  if (state === "jatah habis") return "jatah";
  return state === "gangguan" ? "gangguan" : null;
}
