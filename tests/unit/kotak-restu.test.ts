import { describe, expect, it, vi } from "vitest";
import type { ConsoleCard, Decision } from "@/agent/console/decisions";
import { DecisionDeck } from "@/ui/console/decision-deck";
import { DecisionHistory } from "@/ui/console/decision-history";
import { DecisionStack } from "@/ui/console/decision-stack";
import { layOut, nextAfter } from "@/ui/console/lay-out";
import { NothingToDecide } from "@/ui/console/nothing-to-decide";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const card: ConsoleCard["card"] = {
  title: "Beri diskon 20% untuk pesanan KTH-1016", button: "Setujui diskon", risk: "sedang", undo: "Bisa dibatalkan sebelum dibayar.",
  impact: [{ label: "Total", before: "Rp447.000", after: "Rp362.000" }], evidence: [], quote: "Diskon 20% dong", form: null,
};
const pending: ConsoleCard = {
  id: "a1", status: "pending", customerId: "dimas", customerName: "Dimas Aryo", card, isQuestion: false, isProposal: false, canSaveNote: true, reason: "Sudah langganan.", ruleId: "MND-DISC",
  policyReason: "Di atas batas diskon otomatis 10%.", minutesLeft: 28, minutesGiven: 30, newMessages: [], decidedAt: null, asked: null, change: null, note: null, outcome: null, runId: "r1", conversationId: "c1",
};
const fromMission = { customerId: null, customerName: null, conversationId: null };
const decision: Decision = {
  id: "a1", status: "approved", customerId: "dimas", customerName: "Dimas Aryo", title: card.title, isQuestion: false, isProposal: false, decidedAt: "25 Des 2026, 14.02 WIB", time: "14.02", via: "web",
  asked: null, change: null, note: null, outcome: { isDone: true, text: "Diskon 20% untuk KTH-1016. Total jadi Rp362.000" }, runId: "r1", conversationId: "c1",
};
const common = { ownerName: "Rina", customerId: "dimas", children: "Belum ada yang perlu kamu putuskan." };
const stack = (cards: ConsoleCard[], change: { isAtOrigin?: boolean; history?: Decision[] } = {}) => markupOf(DecisionStack, { cards, ...common, ...change });
const deck = (cards: ConsoleCard[], change: { limit?: number; history?: Decision[] } = {}) => markupOf(DecisionDeck, { cards, ...common, ...change });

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

  it("tanpa kartu yang menunggu, yang tampil keadaan kosong dari halamannya", () => {
    expect(textOf(stack([])).trim()).toBe("Belum ada yang perlu kamu putuskan.");
    expect(textOf(stack([{ ...pending, status: "approved", decidedAt: "14.02" }])).trim()).toBe("Belum ada yang perlu kamu putuskan.");
  });
});

describe("kartu yang berjajar", () => {
  it("semuanya langsung bisa diputuskan, dan tiap kartu punya jalan ke asalnya", () => {
    const html = deck([pending, { ...pending, id: "a2", ...fromMission }]);
    expect(html).not.toContain('name="kartu-restu"');
    expect(textOf(html).match(/Setujui diskon Tolak/g)).toHaveLength(2);
    expect(html).toMatch(/<a[^>]*href="\/percakapan\/c1"[^>]*>Buka percakapan Dimas Aryo<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/misi"[^>]*>Buka misinya<\/a>/);
    expect(html).not.toContain("Belum ada yang perlu");
  });

  it("yang melebihi batasnya tinggal disebut, dengan jalan ke Kotak Restu", () => {
    const cards = ["a1", "a2", "a3", "a4", "a5"].map((id) => ({ ...pending, id }));
    const html = deck(cards, { limit: 3 });
    expect(html.match(/<article/g)).toHaveLength(3);
    expect(html).toMatch(/<a[^>]*href="\/restu"[^>]*>Lihat 2 lainnya di Kotak Restu<\/a>/);
    expect(deck(cards)).not.toContain("lainnya");
  });

  it("arsipnya menyusul di bawah kartu yang menunggu, dengan jalan ke semuanya", () => {
    const html = deck([pending], { history: [{ ...decision, id: "a0", title: "Kirim pengingat ke 2 pelanggan" }] });
    expect(textOf(html)).toMatch(/Beri diskon 20% untuk pesanan KTH-1016 .*Terakhir kamu putuskan .*Kirim pengingat ke 2 pelanggan .*DIRESTUI/);
    expect(html).toContain('href="/restu?tab=diputuskan"');
    expect(textOf(deck([pending]))).not.toContain("Terakhir kamu putuskan");
  });

  it("tanpa kartu yang menunggu, yang tampil keadaan kosong dari halamannya", () => {
    expect(textOf(deck([])).trim()).toBe("Belum ada yang perlu kamu putuskan.");
    expect(textOf(deck([{ ...pending, status: "approved", decidedAt: "14.02" }])).trim()).toBe("Belum ada yang perlu kamu putuskan.");
  });
});

describe("Kotak Restu yang kosong", () => {
  const show = (state: { isPaused: boolean; awaiting: number }) => markupOf(NothingToDecide, state);

  it("mengantar ke pelanggan yang menunggu, atau ke Panggung Demo bila tidak ada", () => {
    expect(show({ isPaused: false, awaiting: 2 })).toMatch(/<a[^>]*href="\/percakapan"[^>]*>2 pelanggan menunggumu di Percakapan/);
    expect(show({ isPaused: false, awaiting: 2 })).not.toContain('href="/demo"');
    expect(show({ isPaused: false, awaiting: 0 })).toMatch(/<a[^>]*href="\/demo"[^>]*>Coba minta diskon sebagai pelanggan/);
  });

  it("selama dijeda tidak menawarkan demo, karena pesannya tidak akan dikerjakan", () => {
    const html = show({ isPaused: true, awaiting: 0 });
    expect(textOf(html)).toContain("Restu sedang dijeda.");
    expect(html).not.toContain("<a");
  });
});

describe("tempat tiap kartu di deretannya", () => {
  const cards = (list: string) => list.split(" ").map((text) => ({ id: text[0]!, status: { "": "pending", "✓": "approved", "×": "expired" }[text.slice(1)]! }));
  const row = (list: string, known: string, fresh = "", limit = Infinity) => layOut(cards(list), [...known], [...fresh], limit).map(({ id }) => id).join("");

  it("yang sudah dicap atau kedaluwarsa tetap di tempatnya, dan yang baru datang menyusul di ujung", () => {
    expect(row("a c b✓", "abc", "b")).toBe("abc");
    expect(row("a c b×", "abc")).toBe("abc");
    expect(row("d a b c", "abc")).toBe("abcd");
  });

  it("yang sudah diputuskan sebelum halamannya dibuka tidak ikut", () => {
    expect(row("a b✓", "a")).toBe("a");
  });

  it("begitu tempatnya habis, kartu berikutnya menggantikan yang selesai, tetapi tidak yang baru saja dicap", () => {
    expect(row("b c d e a✓", "abc", "a", 3)).toBe("abc");
    expect(row("c d e b✓ a✓", "abc", "b", 3)).toBe("dbc");
    expect(row("a b c d", "abc", "", 3)).toBe("abc");
  });

  it("dua keputusan berturut-turut: cap yang pertama belum diganti", () => {
    expect(row("c d e b✓ a✓", "abc", "ab", 3)).toBe("abc");
    expect(row("d e c✓ b✓ a✓", "abc", "bc", 3)).toBe("dbc");
  });

  it("sesudah dicap, yang dituju kartu di kanannya, atau yang paling kiri", () => {
    expect(nextAfter(cards("a b✓ c"), "b")).toBe(2);
    expect(nextAfter(cards("a b✓ c✓"), "c")).toBe(0);
    expect(nextAfter(cards("a✓ b✓"), "b")).toBe(-1);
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
