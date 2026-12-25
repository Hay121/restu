import { sql, type SQL } from "drizzle-orm";
import { mandates } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { pauseStore } from "../../domain/store/pause.ts";
import { countRuns } from "../../domain/store/usage.ts";
import { checkBreaker } from "../policy/breaker.ts";
import { parseMandate } from "../policy/mandate.ts";

export type Start = { status: "running"; startedAt: SQL; mandateVersion: number; autonomyLevel: string };

// Isi awal yang sama untuk setiap run yang mulai dikerjakan, sesudah sekring kerja hariannya diperiksa.
// blownBecause berarti run-nya tidak boleh dimulai. Tokonya dijeda di transaksi ini juga, jadi transaksinya harus disimpan.
export async function claimStart(tx: Tx, tenantId: string, now: Date): Promise<Start | { blownBecause: string }> {
  const [saved] = await tx.select().from(mandates);
  if (!saved) throw new Error("Batas Kuasa toko ini tidak ada.");
  const mandate = parseMandate(saved.settings);
  const blown = checkBreaker({ fuse: "runs_per_day", total: (await countRuns(tx, now)) + 1 }, mandate);
  if (blown) {
    await pauseStore(tx, tenantId, blown.reason);
    return { blownBecause: blown.reason };
  }
  // Jam basis data sesudah kuncinya didapat, jadi balasan pemilik yang lebih dulu tersimpan pasti lebih tua.
  return { status: "running", startedAt: sql`clock_timestamp()`, mandateVersion: saved.version, autonomyLevel: mandate.autonomy_level };
}
