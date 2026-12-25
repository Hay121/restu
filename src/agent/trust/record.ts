import { eq } from "drizzle-orm";
import { trustStats } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import type { Approval } from "../approvals/seal.ts";
import { countDecision, type Verdict } from "./streak.ts";

// Dipanggil sekali untuk tiap keputusan pemilik, di transaksi yang sama. Kartu yang kedaluwarsa atau ditarik tidak sampai ke
// sini, karena bukan pemilik yang memutuskannya.
export async function updateTrust(tx: Tx, { tenantId, patternKey }: Approval, verdict: Verdict): Promise<void> {
  if (!patternKey || !env().FEATURE_TRUST) return;
  await tx.insert(trustStats).values({ tenantId, patternKey }).onConflictDoNothing();
  // Dikunci, supaya dua keputusan yang datang bersamaan sama-sama terhitung.
  const [before] = await tx.select().from(trustStats).where(eq(trustStats.patternKey, patternKey)).for("update");
  if (!before) throw new Error(`Hitungan ${patternKey} tidak ditemukan.`);
  await tx.update(trustStats).set(countDecision(before, verdict, new Date())).where(eq(trustStats.patternKey, patternKey));
}
