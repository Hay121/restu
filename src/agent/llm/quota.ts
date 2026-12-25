import { JUDGE_STORE_ID } from "../../domain/demo/judge.ts";
import type { Env } from "../../lib/env.ts";

const DAY_SECONDS = 86_400;

export const quotaScope = (modelId: string) => `llm:${modelId}`;
export const quotaSlot = (modelId: string, now = new Date()) => ({ scope: quotaScope(modelId), windowSeconds: DAY_SECONDS, now: quotaDay(now) });

// Hitungannya satu untuk semua toko. Selain toko juri berhenti lebih awal, jadi sisanya selalu ada untuk juri.
export function dailyLimit(modelId: string, config: Env, tenantId?: string): number {
  const reservedPct = config.DEMO_JUDGE_CODE && tenantId !== JUDGE_STORE_ID ? config.LLM_JUDGE_RESERVE_PCT : 0;
  return Math.floor(((config.LLM_DAILY_REQUEST_LIMITS[modelId] ?? 0) * (100 - reservedPct)) / 100);
}

const pacificDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" });

// Kuota harian Google berganti tengah malam waktu Pasifik (14.00 atau 15.00 WIB). Hasilnya tanggal di sana,
// ditulis sebagai tengah malam UTC supaya satu hari Pasifik selalu jatuh di satu hitungan.
export const quotaDay = (now: Date) => new Date(pacificDate.format(now));
