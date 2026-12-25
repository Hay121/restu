import { canBypassRls } from "../db/health.ts";
import { withoutTenant } from "../db/tenant.ts";
import { env } from "../lib/env.ts";
import { logError } from "../lib/logger.ts";
import { readLlmStatus, type LlmStatus } from "./llm/status.ts";

type Check = "ok" | "gagal" | "tidak diketahui";
type Provider = "nyata" | "simulasi";
export type Health = {
  // gangguan: aplikasinya tidak bisa dipakai. terbatas: bisa dipakai, tetapi agennya sedang tidak bisa memakai AI.
  status: "ok" | "terbatas" | "gangguan";
  checks: { database: Check; isolation: Check; llm: LlmStatus["state"] | "tidak diketahui"; payments: Provider; shipping: Provider };
  llm: { lastAnswerAt: string | null; quotaUsedPct: number | null };
};

// Keadaan semua yang dibutuhkan agen, tanpa memanggil AI atau penyedia luar. Untuk pembayaran dan kurir yang dilaporkan
// hanya pilihannya di konfigurasi.
export async function checkHealth(now = new Date()): Promise<Health> {
  const config = env();
  const providers = {
    payments: config.PAYMENT_PROVIDER === "mock" ? "simulasi" : "nyata",
    shipping: config.SHIPPING_PROVIDER === "mock" ? "simulasi" : "nyata",
  } as const;
  try {
    const { bypassesRls, llm } = await withoutTenant(async (tx) => ({ bypassesRls: await canBypassRls(tx), llm: await readLlmStatus(tx, config, now) }));
    const isLimited = llm.state === "gangguan" || llm.state === "jatah habis";
    return {
      status: bypassesRls ? "gangguan" : isLimited ? "terbatas" : "ok",
      checks: { database: "ok", isolation: bypassesRls ? "gagal" : "ok", llm: llm.state, ...providers },
      llm: { lastAnswerAt: llm.lastAnswerAt?.toISOString() ?? null, quotaUsedPct: llm.quotaUsedPct },
    };
  } catch (error) {
    logError("basis data tidak bisa dihubungi", {}, error);
    return {
      status: "gangguan",
      checks: { database: "gagal", isolation: "tidak diketahui", llm: "tidak diketahui", ...providers },
      llm: { lastAnswerAt: null, quotaUsedPct: null },
    };
  }
}
