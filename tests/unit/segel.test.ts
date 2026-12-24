import { describe, expect, it } from "vitest";
import { canonical, isSealed, sealOf } from "@/agent/approvals/seal";

const approval = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  callId: "panggilan-1",
  toolName: "apply_discount",
  args: { reason: "Pelanggan lama.", order_code: "KTH-1016", percent: 20 },
  card: {
    button: "Beri diskon",
    title: "Beri diskon 20% untuk pesanan KTH-1016",
    risk: "sedang" as const,
    undo: "Bisa dibatalkan sebelum dibayar.",
    impact: [{ label: "Total", before: "Rp425.000", after: "Rp340.000" }],
    evidence: [],
    quote: null,
    form: null,
  },
  status: "pending" as const,
  finalArgs: null,
};

describe("segel Kartu Restu", () => {
  it("tidak bergantung pada urutan kunci, karena jsonb tidak menyimpannya", () => {
    expect(canonical({ b: [{ d: 1, c: 2 }], a: null })).toBe('{"a":null,"b":[{"c":2,"d":1}]}');
    const reordered = { percent: 20, order_code: "KTH-1016", reason: "Pelanggan lama." };
    expect(sealOf({ ...approval, args: reordered })).toBe(sealOf(approval));
  });

  it("membedakan urutan isi daftar, karena itu memang berbeda", () => {
    expect(canonical([1, 2])).not.toBe(canonical([2, 1]));
  });

  it.each([
    ["toko", { tenantId: "33333333-3333-4333-8333-333333333333" }],
    ["run", { runId: "33333333-3333-4333-8333-333333333333" }],
    ["panggilan", { callId: "panggilan-2" }],
    ["tool", { toolName: "issue_refund" }],
    ["argumen", { args: { ...approval.args, percent: 21 } }],
    ["yang dibaca pemilik", { card: { ...approval.card, title: "Beri diskon 5% untuk pesanan KTH-1016" } }],
    ["keputusan", { status: "approved" as const }],
    ["argumen dari pemilik", { finalArgs: { ...approval.args, percent: 15 } }],
  ])("berubah bila %s-nya berubah", (_part, change) => {
    const row = { ...approval, seal: sealOf(approval) };
    expect(isSealed(row)).toBe(true);
    expect(isSealed({ ...row, ...change })).toBe(false);
  });

  it("menolak segel kosong", () => {
    expect(isSealed({ ...approval, seal: "" })).toBe(false);
  });
});
