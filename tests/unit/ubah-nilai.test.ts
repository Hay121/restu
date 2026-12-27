import { describe, expect, it, vi } from "vitest";
import type { ApprovalView } from "@/agent/approvals/read";
import { ApprovalCard } from "@/ui/stage/approval-card";
import type { NumberForm } from "@/ui/stage/edit-field";
import { openScreen } from "./live-view";
import { textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

const card: ApprovalView["card"] = {
  title: "Beri diskon 20% untuk pesanan KTH-1016",
  button: "Setujui diskon",
  risk: "sedang",
  undo: "Bisa dibatalkan sebelum dibayar.",
  impact: [{ label: "Total", before: "Rp447.000", after: "Rp362.000" }],
  evidence: ["Dimas Aryo: 4 pesanan, total belanja Rp918.500"],
  quote: "Diskon 20% dong",
  form: { field: "percent", value: 20, max: 30, currentPct: 0, subtotalIdr: 425_000, shippingCostIdr: 22_000, costIdr: 263_500 },
};
const refund: ApprovalView["card"] = { ...card, button: "Kembalikan", impact: [{ label: "Dibayar pelanggan", after: "Rp148.000" }], form: { field: "amount_idr", value: 148_000, max: 148_000 } };
const pending: ApprovalView = {
  id: "a1", status: "pending", customerId: "dimas", customerName: "Dimas Aryo", card, isQuestion: false, isProposal: false, canSaveNote: true, reason: null, ruleId: "MND-DISC",
  policyReason: "Di atas batas diskon otomatis 10%.", minutesLeft: 28, minutesGiven: 30, newMessages: [], decidedAt: null, asked: null, change: null, note: null, outcome: null,
};
const onDecide = vi.fn(async (): Promise<string | null> => null);

function open(shown = card) {
  const screen = openScreen(ApprovalCard, { approval: { ...pending, card: shown }, form: shown.form as NumberForm, isFirst: true, source: null, onDecide });
  const foot = () => screen.html().split("sticky bottom-(--dasar-lekat)")[1]!;
  return { ...screen, foot, shown: () => textOf(foot()) };
}

it("sebab gagalnya persetujuan tidak ikut terbawa ke formulir penolakan", async () => {
  onDecide.mockResolvedValueOnce("Belum terkirim.");
  const { shown, press } = open();
  await press("Setujui diskon 20%");
  expect(shown()).toContain("Belum terkirim.");
  press("Tolak");
  expect(shown()).toContain("Tolak permintaan ini");
  expect(shown()).not.toContain("Belum terkirim.");
});

describe("mengubah nilainya sebelum menyetujui", () => {
  // Di ponsel yang pendek, yang tidak ikut menempel tertutup oleh yang menempel.
  it("mistarnya ikut menempel di antara total dan tombolnya, dan yang lain mengalah", () => {
    const { foot, shown, press } = open();
    expect(foot()).not.toContain('type="range"');
    press("Ubah persennya");
    expect(foot()).toMatch(/<input[^>]*type="range"/);
    expect(shown()).toMatch(/Total Rp447\.000 Rp362\.000 .*Diskon .*15% 20% 25% 30% Batal ubah Setujui diskon 20%/);
    expect(shown()).not.toMatch(/Tolak|Ubah persennya/);
  });

  it("totalnya ikut berubah, dan nilai itulah yang disetujui", async () => {
    const { shown, press } = open();
    press("Ubah persennya");
    press("15%");
    expect(shown()).toMatch(/Total Rp447\.000 Rp383\.250 .*Setujui diskon 15%/);
    await press("Setujui diskon 15%");
    expect(onDecide).toHaveBeenLastCalledWith({ kind: "approve", value: 15, messagesSeen: 0 });
  });

  it("dibatalkan: nilainya kembali ke yang diminta, dan tombol lainnya muncul lagi", () => {
    const { foot, shown, press } = open();
    press("Ubah persennya");
    press("15%");
    press("Batal");
    expect(foot()).not.toContain('type="range"');
    expect(shown()).toContain("Total Rp447.000 Rp362.000 Setujui diskon 20% Ubah persennya Tolak");
  });

  it("jumlah uang: isiannya menggantikan tombol lain di tempat yang sama", () => {
    const { foot, shown, press } = open(refund);
    press("Ubah jumlahnya");
    expect(foot()).toMatch(/<input[^>]*inputMode="numeric"[^>]*value="148000"/i);
    expect(shown()).toMatch(/Dikembalikan Rp148\.000 .*Paling banyak Rp148\.000.* Batal ubah Kembalikan Rp148\.000/);
    expect(shown()).not.toMatch(/Tolak|Ubah jumlahnya/);
  });
});
