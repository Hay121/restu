import { describe, expect, it } from "vitest";
import type { Overrun } from "@/agent/policy/decision";
import { parseMandate, type Mandate } from "@/agent/policy/mandate";
import { courierRule, discountRule, orderRule, refundRule } from "@/agent/policy/rules";
import { bandOf, currentLimit, describeBand, highestLimit, LIMITS, patternKeyOf, raiseLimit, readPatternKey, type LimitName } from "@/agent/trust/limits";
import { countDecision, proposalFor, type Pattern } from "@/agent/trust/streak";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { RANGES } from "@/ui/mandate/zones";

const mandate = parseMandate(DEFAULT_MANDATE); // Diskon 10% dari paling tinggi 30%, tagihan Rp2.000.000, refund Rp0, selisih ongkir Rp5.000.
const withDiscount = (auto_max_pct: number, hard_max_pct: number): Mandate => ({ ...mandate, discount: { auto_max_pct, hard_max_pct } });

describe("pola aksi", () => {
  it.each<[LimitName, number, string]>([
    ["discount", 11, "discount:10-15"],
    ["discount", 15, "discount:10-15"],
    ["discount", 16, "discount:15-20"],
    ["discount", 20, "discount:15-20"],
    ["discount", 30, "discount:25-30"],
    ["order", 2_000_001, "order:2000000-2500000"],
    ["order", 2_500_000, "order:2000000-2500000"],
    ["order", 2_500_001, "order:2500000-3000000"],
    ["refund", 1, "refund:0-50000"],
    ["refund", 50_000, "refund:0-50000"],
    ["refund", 50_001, "refund:50000-100000"],
    ["shipping", 5_001, "shipping:5000-10000"],
    ["shipping", 10_000, "shipping:5000-10000"],
  ])("%s senilai %i masuk pola %s, dan kuncinya bisa dibaca balik", (limit, value, key) => {
    const band = bandOf({ limit, value });
    expect(patternKeyOf(band)).toBe(key);
    expect(readPatternKey(key)).toEqual(band);
  });

  it.each(["discount", "discount:10", "diskon:10-15", "discount:a-b", "toString:0-5"])("kunci yang bukan buatan server ditolak: %s", (key) => {
    expect(() => readPatternKey(key)).toThrow(key);
  });

  it("ditulis seperti yang dibaca pemilik", () => {
    expect(["discount:10-15", "order:2000000-2500000", "refund:0-50000", "shipping:5000-10000"].map((key) => describeBand(readPatternKey(key)))).toEqual([
      "diskon 10–15%",
      "tagihan Rp2.000.000–Rp2.500.000",
      "refund Rp0–Rp50.000",
      "kenaikan ongkir Rp5.000–Rp10.000",
    ]);
  });
});

// Yang dihitung hanya restu yang diminta karena ambang angka. Menaikkan ambangnya tidak mengubah apa pun untuk restu yang lain.
describe("batas yang dilewati ditulis di keputusannya", () => {
  const overOf = (decision: object): Overrun | undefined => (decision as { over?: Overrun }).over;
  const noRulings = { problem: null, approvedPct: null, refusedPct: null };
  const refund = { paidIdr: 300_000, refusals: 0, isMission: false };
  const parcel = { costIdr: 30_000, paidIdr: 22_000, cancelledTimes: 0, hasLeftStore: false, isStoppedByStore: false };

  it.each<[string, object, Overrun]>([
    ["diskon", discountRule({ percent: 20, ...noRulings }, mandate), { limit: "discount", value: 20 }],
    ["nilai pesanan", orderRule({ valueIdr: 2_200_000, discountPct: 0, problem: null }, mandate), { limit: "order", value: 2_200_000 }],
    ["refund", refundRule({ ...refund, amountIdr: 48_000 }, mandate), { limit: "refund", value: 48_000 }],
    ["selisih ongkir", courierRule(parcel, mandate), { limit: "shipping", value: 8_000 }],
  ])("%s di atas ambang", (_case, decision, over) => {
    expect(decision).toMatchObject({ kind: "REQUIRE_APPROVAL" });
    expect(overOf(decision)).toEqual(over);
  });

  it.each<[string, object]>([
    ["diskon lebih besar dari yang ditetapkan pemilik", discountRule({ percent: 9, ...noRulings, approvedPct: 5 }, mandate)],
    ["refund yang pernah ditolak", refundRule({ ...refund, amountIdr: 48_000, refusals: 1 }, mandate)],
    ["refund lewat misi", refundRule({ ...refund, amountIdr: 48_000, isMission: true }, mandate)],
    ["kurir sesudah barangnya pernah dibawa", courierRule({ ...parcel, costIdr: 22_000, hasLeftStore: true }, mandate)],
  ])("%s bukan soal ambang", (_case, decision) => {
    expect(decision).toMatchObject({ kind: "REQUIRE_APPROVAL" });
    expect(overOf(decision)).toBeUndefined();
  });
});

describe("menghitung keputusan pemilik", () => {
  const now = new Date("2026-12-25T05:00:00Z");
  const before = { streak: 4, approved: 6, edited: 1, rejected: 2, lastRejectedAt: new Date("2026-12-01T05:00:00Z") };

  it.each([
    ["approved", { ...before, streak: 5, approved: 7 }],
    ["edited_approved", { ...before, streak: 0, edited: 2 }],
    ["rejected", { ...before, streak: 0, rejected: 3, lastRejectedAt: now }],
  ] as const)("%s", (verdict, after) => {
    expect(countDecision(before, verdict, now)).toEqual(after);
  });
});

describe("kapan kenaikan batas diusulkan", () => {
  const now = new Date("2026-12-25T05:00:00Z");
  const rules = { target: 5, now };
  const pattern = (patternKey: string, change: Partial<Pattern> = {}): Pattern => ({ patternKey, streak: 5, lastRejectedAt: null, proposalOpen: false, ...change });
  const propose = (key: string, patterns: Pattern[], settings = mandate) => proposalFor(readPatternKey(key), patterns, settings, rules);

  it.each([
    [0, null],
    [4, null],
    [5, 15],
    [6, 15],
  ])("rentetan %i dari target 5: %s", (streak, proposed) => {
    expect(propose("discount:10-15", [pattern("discount:10-15", { streak })])).toBe(proposed);
  });

  it("pola yang belum pernah dihitung tidak diusulkan", () => {
    expect(propose("discount:10-15", [])).toBeNull();
    expect(propose("discount:10-15", [pattern("discount:15-20")])).toBeNull();
  });

  it.each<[string, Mandate, number | null]>([
    ["discount:15-20", mandate, 20],
    ["discount:25-30", mandate, 30],
    ["discount:10-15", withDiscount(12, 30), 15],
    ["discount:10-15", withDiscount(15, 30), null], // Batasnya sudah setinggi itu.
    ["discount:10-15", withDiscount(18, 30), null],
    ["discount:10-15", withDiscount(10, 12), 12], // Tidak pernah melewati diskon tertinggi (INV-02).
    ["discount:25-30", withDiscount(10, 28), 28],
    ["discount:25-30", withDiscount(10, 25), null], // Tidak ada nilai di pola ini yang ikut terbuka.
    ["discount:30-35", mandate, null],
    ["order:2000000-2500000", mandate, 2_500_000],
    ["order:4500000-5000000", mandate, 5_000_000],
    ["order:5000000-5500000", mandate, null], // Di luar jangkauan penggesernya, jadi hanya pemilik yang bisa mengaturnya.
    ["refund:0-50000", mandate, 50_000],
    ["refund:450000-500000", mandate, 500_000],
    ["refund:500000-550000", mandate, null],
    ["shipping:5000-10000", mandate, 10_000],
    ["shipping:45000-50000", mandate, 50_000],
    ["shipping:50000-55000", mandate, null],
  ])("%s", (key, settings, proposed) => {
    expect(propose(key, [pattern(key)], settings)).toBe(proposed);
  });

  const daysAgo = (days: number, extraMs = 0) => new Date(now.getTime() - days * 86_400_000 + extraMs);

  it.each<[string, string, Pattern[], number | null]>([
    ["polanya ditolak kurang dari 14 hari lalu", "discount:10-15", [pattern("discount:10-15", { lastRejectedAt: daysAgo(14, 1) })], null],
    ["polanya ditolak tepat 14 hari lalu", "discount:10-15", [pattern("discount:10-15", { lastRejectedAt: daysAgo(14) })], 15],
    // Batas 20% juga membuka 12%, yang baru kemarin ditolak.
    ["diskon yang lebih kecil ditolak kemarin", "discount:15-20", [pattern("discount:15-20"), pattern("discount:10-15", { streak: 0, lastRejectedAt: daysAgo(1) })], null],
    ["diskon yang lebih besar ditolak kemarin", "discount:10-15", [pattern("discount:10-15"), pattern("discount:15-20", { streak: 0, lastRejectedAt: daysAgo(1) })], 15],
    ["refund ditolak kemarin", "discount:10-15", [pattern("discount:10-15"), pattern("refund:0-50000", { streak: 0, lastRejectedAt: daysAgo(1) })], 15],
    ["usulannya masih menunggu", "discount:10-15", [pattern("discount:10-15", { proposalOpen: true })], null],
    // Menyetujui salah satunya pasti membuat yang lain tidak cocok lagi.
    ["usulan lain untuk batas yang sama masih menunggu", "discount:10-15", [pattern("discount:10-15"), pattern("discount:15-20", { proposalOpen: true })], null],
    ["usulan untuk batas lain masih menunggu", "discount:10-15", [pattern("discount:10-15"), pattern("refund:0-50000", { proposalOpen: true })], 15],
  ])("%s", (_case, key, patterns, proposed) => {
    expect(propose(key, patterns)).toBe(proposed);
  });
});

describe("batas yang bisa diusulkan", () => {
  const limits = Object.keys(LIMITS) as LimitName[];

  it("nilai sekarangnya dibaca dari Batas Kuasa, dan menaikkannya tidak mengubah yang lain", () => {
    expect(limits.map((limit) => [limit, currentLimit(limit, mandate)])).toEqual([["discount", 10], ["order", 2_000_000], ["refund", 0], ["shipping", 5_000]]);
    expect(raiseLimit("discount", mandate, 20)).toEqual({ ...mandate, discount: { auto_max_pct: 20, hard_max_pct: 30 } });
    expect(raiseLimit("order", mandate, 2_500_000)).toEqual({ ...mandate, order: { auto_max_idr: 2_500_000 } });
    expect(raiseLimit("refund", mandate, 50_000)).toEqual({ ...mandate, refund: { auto_max_idr: 50_000 } });
    expect(raiseLimit("shipping", mandate, 10_000)).toEqual({ ...mandate, shipping: { auto_book_when_paid: true, cost_tolerance_idr: 10_000 } });
  });

  it("yang diusulkan selalu bisa digeser lagi di halaman Batas Kuasa", () => {
    for (const limit of limits) {
      const { tool, step } = LIMITS[limit];
      const slider = RANGES[tool];
      expect(step % slider.step).toBe(0);
      expect(highestLimit(limit, mandate)).toBe(limit === "discount" ? mandate.discount.hard_max_pct : slider.max);
    }
  });
});
