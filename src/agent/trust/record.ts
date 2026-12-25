import { asc, eq } from "drizzle-orm";
import { mandates, trustStats } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import type { Approval } from "../approvals/seal.ts";
import { parseMandate } from "../policy/mandate.ts";
import { readPatternKey } from "./limits.ts";
import { openProposal } from "./proposals.ts";
import { countDecision, progressOf, type Verdict } from "./streak.ts";

// Dipanggil sekali untuk tiap keputusan pemilik, di transaksi yang sama. Kartu yang kedaluwarsa atau ditarik tidak sampai ke
// sini, karena bukan pemilik yang memutuskannya.
export async function updateTrust(tx: Tx, { tenantId, patternKey }: Approval, verdict: Verdict): Promise<void> {
  const { FEATURE_TRUST: isOn, TRUST_STREAK_TARGET: target } = env();
  if (!patternKey || !isOn) return;
  const now = new Date();
  await tx.insert(trustStats).values({ tenantId, patternKey }).onConflictDoNothing();
  // Semua pola dikunci, supaya dua keputusan yang datang bersamaan sama-sama terhitung dan tidak sama-sama membuat usulan.
  const patterns = await tx.select().from(trustStats).orderBy(asc(trustStats.patternKey)).for("update");
  const before = patterns.find((pattern) => pattern.patternKey === patternKey);
  if (!before) throw new Error(`Hitungan ${patternKey} tidak ditemukan.`);
  const change = countDecision(before, verdict, now);
  await tx.update(trustStats).set(change).where(eq(trustStats.patternKey, patternKey));

  const [saved] = await tx.select().from(mandates);
  if (!saved) throw new Error("Toko ini belum punya Batas Kuasa.");
  const mandate = parseMandate(saved.settings);
  const counted = patterns.map((pattern) => (pattern === before ? { ...pattern, ...change } : pattern));
  const progress = progressOf(readPatternKey(patternKey), counted, mandate, { target, now });
  if (progress.kind === "due") await openProposal(tx, { tenantId, patternKey, to: progress.to, streak: before.streak + 1, mandate });
}
