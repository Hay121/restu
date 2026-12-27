import { describe, expect, it, vi } from "vitest";
import type { ConsoleCard, Decision } from "@/agent/console/decisions";
import { DecisionHistory } from "@/ui/console/decision-history";
import { DecisionStack } from "@/ui/console/decision-stack";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const card: ConsoleCard["card"] = {
  title: "Beri diskon 20% untuk pesanan KTH-1016", button: "Setujui diskon", risk: "sedang", undo: "Bisa dibatalkan sebelum dibayar.",
  impact: [{ label: "Total", before: "Rp447.000", after: "Rp362.000" }], evidence: [], quote: "Diskon 20% dong", form: null,
};
const pending: ConsoleCard = {
  id: "a1", status: "pending", customerId: "dimas", customerName: "Dimas Aryo", card, isQuestion: false, isProposal: false, canSaveNote: true, reason: "Sudah langganan.", ruleId: "MND-DISC",
  policyReason: "Di atas batas diskon otomatis 10%.", minutesLeft: 28, minutesGiven: 30, newMessages: [], decidedAt: null, change: null, note: null, outcome: null, runId: "r1", conversationId: "c1",
};
const fromMission = { customerId: null, customerName: null, conversationId: null };
const decision: Decision = {
  id: "a1", status: "approved", customerId: "dimas", customerName: "Dimas Aryo", title: card.title, isQuestion: false, isProposal: false, decidedAt: "25 Des 2026, 14.02 WIB", time: "14.02", via: "web",
  change: null, note: null, outcome: { isDone: true, text: "Diskon 20% untuk KTH-1016. Total jadi Rp362.000" }, runId: "r1", conversationId: "c1",
};
const stack = (cards: ConsoleCard[], change: { limit?: number; isAtOrigin?: boolean; history?: Decision[] } = {}) =>
  markupOf(DecisionStack, { cards, ownerName: "Rina", customerId: "dimas", children: "Belum ada yang perlu kamu putuskan.", ...change });

describe("tumpukan kartu yang menunggu", () => {
  it("hanya yang pertama terbuka, dan tiap kartu punya jalan ke asalnya", () => {
    const html = stack([pending, { ...pending, id: "a2", ...fromMission }]);
    expect(html.match(/<details[^>]*name="kartu-restu"/g)).toHaveLength(2);
    expect(html.match(/<details[^>]*name="kartu-restu"[^>]*open=""/g)).toHaveLength(1);
    expect(html).toMatch(/<a[^>]*href="\/percakapan\/c1"[^>]*>Buka percakapan Dimas Aryo<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/misi"[^>]*>Buka misinya<\/a>/);
    expect(html).not.toContain("Belum ada yang perlu");
  });

  it("usulan batas punya jalan ke Batas Kuasa, bukan ke misi", () => {
    const html = stack([{ ...pending, ...fromMission, runId: null, isProposal: true }]);
    expect(html).toMatch(/<a[^>]*href="\/batas-kuasa"[^>]*>Buka Batas Kuasa<\/a>/);
    expect(html).not.toContain("misinya");
  });

  it("di halaman asalnya sendiri, jalan ke asalnya tidak ditawarkan lagi", () => {
    expect(stack([pending, { ...pending, id: "a2", ...fromMission }], { isAtOrigin: true })).not.toMatch(/Buka percakapan|Buka misinya/);
  });

  it("keputusan sebelumnya menyusul di bawah kartu yang menunggu", () => {
    const text = textOf(stack([pending], { history: [{ ...decision, id: "a0", title: "Kirim pengingat ke 2 pelanggan" }] }));
    expect(text).toMatch(/Beri diskon 20% untuk pesanan KTH-1016 .*Kirim pengingat ke 2 pelanggan .*DIRESTUI/);
    expect(text).toContain("Dimas Aryo, diputuskan lewat web");
  });

  it("yang melebihi batasnya tinggal disebut, dengan jalan ke Kotak Restu", () => {
    const cards = ["a1", "a2", "a3", "a4", "a5"].map((id) => ({ ...pending, id }));
    const html = stack(cards, { limit: 3 });
    expect(html.match(/<details[^>]*name="kartu-restu"/g)).toHaveLength(3);
    expect(html).toMatch(/<a[^>]*href="\/restu"[^>]*>Lihat 2 lainnya di Kotak Restu<\/a>/);
    expect(stack(cards)).not.toContain("lainnya");
  });

  it("tanpa kartu yang menunggu, yang tampil keadaan kosong dari halamannya", () => {
    expect(textOf(stack([])).trim()).toBe("Belum ada yang perlu kamu putuskan.");
    expect(textOf(stack([{ ...pending, status: "approved", decidedAt: "14.02" }])).trim()).toBe("Belum ada yang perlu kamu putuskan.");
  });
});

describe("riwayat keputusan", () => {
  const show = (change: Partial<Decision>) => markupOf(DecisionHistory, { decisions: [{ ...decision, ...change }], ownerName: "Rina" });

  it("memuat cap, siapa, kapan, lewat apa, hasilnya, dan jalan ke Jejak", () => {
    const html = show({});
    for (const text of ["DIRESTUI", "Rina, 14.02", "Dimas Aryo, diputuskan lewat web 25 Des 2026, 14.02 WIB", "Total jadi Rp362.000"]) expect(textOf(html)).toContain(text);
    expect(html).toMatch(/<a[^>]*href="\/jejak\/r1"/);
  });

  it("yang ditolak dicap ditolak, dengan alasannya", () => {
    const shown = textOf(show({ status: "rejected", note: "Harganya sudah pas", outcome: null }));
    for (const text of ["DITOLAK", "Alasanmu: Harganya sudah pas", "Restu akan menawarkan pilihan lain"]) expect(shown).toContain(text);
  });

  it.each([
    ["waktunya habis", { status: "expired" as const }, "Dimas Aryo, waktunya habis 25 Des 2026", "Waktu habis. Aksi dibatalkan dengan aman."],
    ["ditarik", { status: "cancelled" as const }, "Dimas Aryo, dibatalkan 25 Des 2026", "Dibatalkan sebelum diputuskan, jadi tidak ada yang dikerjakan."],
    ["pertanyaan yang dijawab", { isQuestion: true, change: "Boleh, pakai pita" }, "Dimas Aryo, dijawab lewat web 25 Des 2026", "Jawabanmu: Boleh, pakai pita"],
  ])("%s: tidak dicap", (_case, change, when, text) => {
    const shown = textOf(show({ outcome: null, ...change }));
    expect(shown).toContain(when);
    expect(shown).toContain(text);
    expect(shown).not.toMatch(/DIRESTUI|DITOLAK/);
  });

  it("di halaman asalnya sendiri, asal dan jalan ke Jejaknya tidak disebut lagi", () => {
    const html = markupOf(DecisionHistory, { decisions: [decision], ownerName: "Rina", isAtOrigin: true });
    expect(textOf(html)).not.toMatch(/Dimas Aryo|Jejak/);
  });

  it("yang diputuskan lewat Telegram menyebutnya", () => {
    expect(textOf(show({ via: "telegram" }))).toContain("Dimas Aryo, diputuskan lewat Telegram 25 Des 2026");
    expect(textOf(show({ via: "telegram", isQuestion: true, status: "rejected" }))).toContain("dilewati lewat Telegram");
  });

  it("yang dari misi menyebut misinya", () => {
    expect(textOf(show(fromMission))).toContain("Dari misimu, diputuskan lewat web");
  });

  it("usulan batas menyebut asalnya, dan tidak menawarkan langkah yang tidak ada", () => {
    const html = show({ ...fromMission, runId: null, isProposal: true, outcome: null });
    expect(textOf(html)).toContain("Naik Kepercayaan, diputuskan lewat web");
    expect(html).toMatch(/<a[^>]*href="\/batas-kuasa"[^>]*>Buka Batas Kuasa<\/a>/);
    expect(html).not.toMatch(/jejak|misimu/i);
  });
});
