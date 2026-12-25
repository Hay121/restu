import type { Mandate } from "../policy/mandate.ts";
import { currentLimit, highestLimit, readPatternKey, type Band } from "./limits.ts";

const DAY_MS = 86_400_000;
const REJECTION_DAYS = 14;

export type Verdict = "approved" | "edited_approved" | "rejected";
type Counts = { streak: number; approved: number; edited: number; rejected: number; lastRejectedAt: Date | null };
export type Pattern = Pick<Counts, "streak" | "lastRejectedAt"> & { patternKey: string; proposalOpen: boolean };

// Naik Kepercayaan (PRD §5.7). Semuanya fungsi murni tanpa LLM: angka yang sama selalu memberi usulan yang sama.
// Hanya persetujuan tanpa ubahan yang menambah rentetan. Mengubah angkanya berarti pemilik belum setuju dengan pilihan agen.
// Hasilnya hanya hitungan yang berubah.
export function countDecision(before: Omit<Counts, "lastRejectedAt">, verdict: Verdict, now: Date): Partial<Counts> {
  switch (verdict) {
    case "approved":
      return { streak: before.streak + 1, approved: before.approved + 1 };
    case "edited_approved":
      return { streak: 0, edited: before.edited + 1 };
    case "rejected":
      return { streak: 0, rejected: before.rejected + 1, lastRejectedAt: now };
  }
}

// Batas baru yang pantas diusulkan untuk satu pola, atau null bila belum waktunya. patterns: semua pola toko ini.
export function proposalFor(band: Band, patterns: Pattern[], mandate: Mandate, { target, now }: { target: number; now: Date }): number | null {
  const siblings = patterns.map((pattern) => ({ ...pattern, ...readPatternKey(pattern.patternKey) })).filter(({ limit }) => limit === band.limit);
  const streak = siblings.find(({ from }) => from === band.from)?.streak ?? 0;
  if (streak < target) return null;
  // Satu usulan untuk tiap batas: menyetujui salah satunya pasti membuat yang lain tidak cocok lagi.
  if (siblings.some(({ proposalOpen }) => proposalOpen)) return null;

  const proposed = Math.min(band.to, highestLimit(band.limit, mandate));
  if (proposed <= currentLimit(band.limit, mandate) || proposed <= band.from) return null;
  // Batas yang naik membuka semua nilai di bawahnya, jadi penolakan di pola yang lebih kecil ikut menahan.
  const isRecent = (at: Date | null) => at !== null && now.getTime() - at.getTime() < REJECTION_DAYS * DAY_MS;
  if (siblings.some(({ from, lastRejectedAt }) => from < proposed && isRecent(lastRejectedAt))) return null;
  return proposed;
}
