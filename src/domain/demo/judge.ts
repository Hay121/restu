import { and, gt, lt, sql } from "drizzle-orm";
import { auditLog, tenants } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import { isSameSecret } from "../../lib/http.ts";
import { returnSlot, takeSlot } from "../../lib/ratelimit.ts";
import { addHours, addMinutes } from "../../lib/time.ts";
import { fillDemoStore, resetDemoStore, storeExists } from "./sandbox.ts";

// Satu toko untuk semua juri. Id-nya tetap, jadi tidak perlu dicari di antara toko lain. Tahu id-nya saja tidak cukup
// untuk membukanya, karena sesi ditandatangani server.
export const JUDGE_STORE_ID = "6a757269-0000-4000-8000-000000000000";

const HOUR_SECONDS = 3_600;
const WRONG_CODES_PER_HOUR = 20;
const MAX_AGE_HOURS = 24;
const QUIET_MINUTES = 60;

// Hasilnya alasan penolakan, atau null bila kodenya benar dan tokonya siap dibuka.
export async function enterJudgeCode(code: string, visitorId: string): Promise<"kode" | "kode-batas" | null> {
  const attempt = { scope: `kode-juri:${visitorId}`, windowSeconds: HOUR_SECONDS, now: new Date() };
  if (!(await takeSlot({ ...attempt, limit: WRONG_CODES_PER_HOUR }))) return "kode-batas";
  if (!isSameSecret(code.trim(), env().DEMO_JUDGE_CODE)) return "kode";

  await returnSlot(attempt); // Hanya kode yang salah yang dihitung.
  await openJudgeStore();
  return null;
}

// Membuat toko juri bila belum ada. Yang sudah lama dan sedang tidak dipakai diisi ulang, karena tagihan contohnya
// kedaluwarsa sesudah dua hari dan skenarionya tidak bisa dimainkan lagi.
export async function openJudgeStore(now = new Date()) {
  const isStale = and(
    lt(tenants.createdAt, addHours(now, -MAX_AGE_HOURS)),
    sql`not exists (select from ${auditLog} where ${gt(auditLog.createdAt, addMinutes(now, -QUIET_MINUTES))})`,
  );
  if (await resetDemoStore(JUDGE_STORE_ID, { event: "refreshed", onlyIf: isStale })) return;

  try {
    await withTenant(JUDGE_STORE_ID, (tx) => fillDemoStore(tx, { tenantId: JUDGE_STORE_ID, kind: "judge", expiresAt: null }, "judgeCreated"));
  } catch (error) {
    // Juri lain membuatnya di saat yang sama dan lebih dulu selesai.
    if (!(await storeExists(JUDGE_STORE_ID))) throw error;
  }
}
