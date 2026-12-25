import { mandates, trustStats } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { env } from "../../lib/env.ts";
import { parseMandate } from "../policy/mandate.ts";
import { describeBand, readPatternKey } from "./limits.ts";
import { progressOf } from "./streak.ts";

export type TrustView = NonNullable<Awaited<ReturnType<typeof readTrust>>>;

// Bagian Naik Kepercayaan di halaman Batas Kuasa. null bila fiturnya dimatikan.
export async function readTrust(tx: Tx, now = new Date()) {
  const { FEATURE_TRUST: isOn, TRUST_STREAK_TARGET: target } = env();
  if (!isOn) return null;
  const [saved] = await tx.select().from(mandates);
  if (!saved) throw new Error("Toko ini belum punya Batas Kuasa.");
  const mandate = parseMandate(saved.settings);
  const patterns = await tx.select().from(trustStats);
  const sorted = patterns
    .map((pattern) => ({ ...pattern, band: readPatternKey(pattern.patternKey) }))
    .toSorted((a, b) => a.band.limit.localeCompare(b.band.limit) || a.band.from - b.band.from);
  return {
    target,
    patterns: sorted.map(({ patternKey: key, band, streak, approved, edited, rejected }) => {
      const progress = progressOf(band, patterns, mandate, { target, now });
      return { key, name: describeBand(band), streak, approved, edited, rejected, progress };
    }),
  };
}
