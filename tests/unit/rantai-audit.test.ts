import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEntry } from "@/domain/audit/entry";
import type { AuditCheck, AuditProblem } from "@/domain/audit/verify";
import { AuditBook } from "@/ui/console/audit-book";
import { pageOf } from "@/ui/console/audit-check";
import { linkOf } from "@/ui/console/audit-link";
import { forge } from "@/ui/console/forge";
import { openScreen } from "./live-view";
import { textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

const at = new Date("2026-12-25T07:01:00Z"); // 14.01 WIB
const whole: AuditCheck = { total: 5, since: at, lastHash: "0f".repeat(32), problem: null };
const problem = (kind: AuditProblem["kind"]): AuditProblem => ({ kind, seq: 3, summary: "Diskon 15% untuk KTH-1016", createdAt: at });
const entryOf = (seq: number | null): AuditEntry => ({
  id: seq ?? 99, seq, hash: "ab".repeat(32), actor: "agent", isApproved: false, action: "order.billed", label: "Tagihan dibuat", entityType: "order", entityId: "o1",
  orderCode: "KTH-1016", customerName: null, summary: `Catatan ${seq}`, createdAt: at,
});

describe("mata rantai tiap catatan", () => {
  // Urutannya: tanpa nomor, 6 (masuk sesudah pemeriksaannya), 5, 4, 3 (yang bermasalah), 2, 1.
  const states = (check: AuditCheck | null) => [null, 6, 5, 4, 3, 2, 1].map((seq) => linkOf({ seq }, check)).join(" ");
  const nothing = Array(7).fill("unchecked").join(" ");

  it("sebelum diperiksa tidak ada yang mengaku cocok", () => {
    expect(states(null)).toBe(nothing);
  });

  it("rantai utuh: semua cocok, kecuali yang masuk sesudah pemeriksaannya", () => {
    expect(states(whole)).toBe("unchecked unchecked matched matched matched matched matched");
  });

  it.each([
    ["changed", "unchecked unchecked unchecked unchecked broken matched matched"],
    ["missing", "unchecked unchecked unchecked unchecked broken matched matched"],
    ["unlinked", "unchecked unchecked unchecked unchecked broken unchecked unchecked"], // Yang ditulis ulang bisa catatan sebelumnya.
    ["unchained", "broken unchecked unchecked unchecked unchecked matched matched"],
  ] as const)("rantai putus: hanya yang sebelum masalahnya yang cocok (%s)", (kind, expected) => {
    expect(states({ ...whole, problem: problem(kind) })).toBe(expected);
  });
});

it.each([
  ["changed", "/audit?sebelum=4"],
  ["unlinked", "/audit?sebelum=4"],
  ["missing", "/audit?sebelum=5"], // Catatannya sendiri tidak ada, jadi yang dibuka tempatnya: di bawah nomor 4.
  ["unchained", "/audit"], // Yang tanpa nomor selalu di paling atas halaman pertama.
] as const)("tautan ke catatan bermasalah membuka halaman yang memuatnya: %s", (kind, address) => {
  expect(pageOf(problem(kind))).toBe(address);
});

it.each([
  ["Diskon 20% (Rp85.000) diberikan untuk KTH-1016", "Diskon 5% (Rp85.000) diberikan untuk KTH-1016"],
  ["Diskon 5% diberikan", "Diskon 50% diberikan"],
  ["Pembayaran Rp1.250.000 diterima", "Pembayaran Rp125.000 diterima"],
])("catatan yang dicontohkan diubah orang: %s", (summary, forged) => {
  const { head, now, tail } = forge(summary)!;
  expect(head + now + tail).toBe(forged);
  expect(forge("Pesan pelanggan masuk")).toBeNull();
});

describe("tombol Verifikasi rantai", () => {
  const open = (seqs: number[] = [5, 4, 3, 2, 1], entries = seqs.map(entryOf)) => {
    const { html, press } = openScreen(AuditBook, { entries, caption: "5 catatan", tools: null, empty: null, children: null });
    return { press, text: () => textOf(html()), html };
  };
  const answer = (check: AuditCheck | { error: string }, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(check, { status })));
  beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: true }))); // Tanpa gerak, jadi hasilnya langsung disebut.
  afterEach(() => vi.unstubAllGlobals());

  it("menyebut hasilnya, lalu bisa diperiksa lagi", async () => {
    const { press, text } = open();
    expect(text()).not.toContain("cocok");
    answer(whole);
    await press("Verifikasi rantai");
    expect(text()).toContain("5 catatan cocok, dari 25 Des 14.01 sampai sekarang.");
    expect(text()).toContain("Verifikasi lagi");
  });

  it("contoh catatan yang diubah mengaku hanya contoh, menunjuk barisnya, dan bisa dikembalikan", async () => {
    const { press, text } = open();
    answer(whole);
    await press("Verifikasi rantai");
    press("Coba ubah satu");
    expect(text()).toMatch(/Contoh di layar saja Catatan nomor 4 diubah sesudah ditulis: “Catatan 4” \(25 Des 14\.01\)\. 3 catatan sebelumnya masih cocok\./);
    expect(text()).toContain("Catatan aslimu tetap utuh.");
    expect(text().match(/Isinya tidak cocok dengan kodenya/g)).toHaveLength(1);
    expect(text()).not.toContain("Lihat catatannya"); // Barisnya sudah di layar ini.
    press("Kembalikan");
    expect(text()).toContain("5 catatan cocok");
    expect(text()).not.toMatch(/Contoh di layar saja|tidak cocok/);
  });

  it("contohnya memilih catatan yang ada angkanya, dan isi aslinya terbaca di sebelah yang palsu", async () => {
    const entries = [5, 4, 3, 2, 1].map(entryOf).map((entry) => (entry.seq === 2 ? { ...entry, summary: "Tagihan KTH-1016 sebesar Rp204.000 dibuat" } : entry));
    const { press, text, html } = open([], entries);
    answer(whole);
    await press("Verifikasi rantai");
    press("Coba ubah satu");
    expect(text()).toContain("Catatan nomor 2 diubah sesudah ditulis: “Tagihan KTH-1016 sebesar Rp20.400 dibuat” (25 Des 14.01).");
    expect(html()).toMatch(/<s[^>]*>Rp204\.000<\/s> <span[^>]*>Rp20\.400</);
    press("Kembalikan");
    expect(html()).not.toContain("<s ");
  });

  it("rantai yang sungguh putus disebut apa adanya, dengan jalan ke catatannya, tanpa contoh", async () => {
    const { press, text, html } = open();
    answer({ ...whole, problem: problem("changed") });
    await press("Verifikasi rantai");
    expect(text()).toContain("Catatan nomor 3 diubah sesudah ditulis: “Diskon 15% untuk KTH-1016” (25 Des 14.01). 2 catatan sebelumnya masih cocok.");
    expect(html()).toMatch(/href="\/audit\?sebelum=4"[^>]*>Lihat catatannya/);
    expect(text()).not.toMatch(/Contoh di layar saja|Coba ubah satu/);
  });

  it("satu catatan yang tampil tidak cukup untuk contohnya", async () => {
    const { press, text } = open([1]);
    answer({ ...whole, total: 1 });
    await press("Verifikasi rantai");
    expect(text()).toContain("1 catatan cocok");
    expect(text()).not.toContain("Coba ubah satu");
  });

  it("yang ditolak server tidak mengaku sudah diperiksa", async () => {
    const { press, text } = open();
    answer({ error: "Tunggu semenit, lalu coba lagi." }, 429);
    await press("Verifikasi rantai");
    expect(text()).not.toContain("cocok");
    expect(text()).toContain("Verifikasi rantai");
  });
});
