import { standingRule } from "../policy/engine.ts";
import type { Mandate } from "../policy/mandate.ts";
import { findTool } from "../tools/registry.ts";
import { currentLimit, highestLimit, LIMITS, readPatternKey, type Band, type LimitName } from "./limits.ts";

const DAY_MS = 86_400_000;
const REJECTION_DAYS = 14;

export type Verdict = "approved" | "edited_approved" | "rejected";
type Counts = { streak: number; approved: number; edited: number; rejected: number; lastRejectedAt: Date | null };
export type Pattern = Pick<Counts, "streak" | "lastRejectedAt"> & { patternKey: string; proposalOpen: boolean };

// Sampai mana satu pola. Hanya "due" yang menjadi usulan. Sisanya sebab kenapa belum, yang ditulis di halaman Batas Kuasa.
export type Progress =
  | { kind: "proposed" } // Usulannya sedang menunggu pemilik.
  | { kind: "unused" } // Aksinya selalu minta restu atau dilarang, berapa pun batasnya.
  | { kind: "automatic" } // Seluruh polanya sudah di dalam batas.
  | { kind: "highest" } // Batasnya tidak bisa diusulkan lebih tinggi lagi.
  | { kind: "queued" } // Usulan lain untuk batas yang sama belum diputuskan.
  | { kind: "held"; until: Date } // Belum lama ini ada yang ditolak.
  | { kind: "counting"; left: number }
  | { kind: "due"; to: number }; // to: batas baru yang pantas diusulkan.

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

// patterns: semua pola toko ini, karena satu batas bisa punya beberapa pola.
export function progressOf(band: Band, patterns: Pattern[], mandate: Mandate, { target, now }: { target: number; now: Date }): Progress {
  const siblings = patterns.map((pattern) => ({ ...pattern, ...readPatternKey(pattern.patternKey) })).filter(({ limit }) => limit === band.limit);
  const own = siblings.find(({ from }) => from === band.from);
  if (own?.proposalOpen) return { kind: "proposed" };
  if (!isInCharge(band.limit, mandate)) return { kind: "unused" };

  const current = currentLimit(band.limit, mandate);
  const to = Math.min(band.to, highestLimit(band.limit, mandate));
  if (band.to <= current) return { kind: "automatic" };
  if (to <= current || to <= band.from) return { kind: "highest" };
  // Satu usulan untuk tiap batas: menyetujui salah satunya pasti membuat yang lain tidak cocok lagi.
  if (siblings.some(({ proposalOpen }) => proposalOpen)) return { kind: "queued" };
  // Batas yang naik membuka semua nilai di bawahnya, jadi penolakan di pola yang lebih kecil ikut menahan.
  const rejections = siblings.filter(({ from }) => from < to).map(({ lastRejectedAt }) => lastRejectedAt?.getTime() ?? 0);
  const until = new Date(Math.max(...rejections, 0) + REJECTION_DAYS * DAY_MS);
  if (until > now) return { kind: "held", until };

  const left = target - (own?.streak ?? 0);
  return left > 0 ? { kind: "counting", left } : { kind: "due", to };
}

// Batas angkanya baru menentukan bila aksinya boleh otomatis. Selama tingkat otonomi atau matriks aksinya selalu minta restu,
// menaikkannya tidak mengubah apa pun.
function isInCharge(limit: LimitName, mandate: Mandate): boolean {
  const tool = findTool(LIMITS[limit].tool);
  return tool !== undefined && standingRule(tool, mandate) === null && (limit !== "shipping" || mandate.shipping.auto_book_when_paid);
}
