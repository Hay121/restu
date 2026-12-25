import { describe, expect, it } from "vitest";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import { TracePanel } from "@/ui/stage/trace-panel";
import { markupOf, showDesk as showStage, textOf } from "./stage-view";

const event: ToolEvent = {
  kind: "tool", id: "p1", at: "2026-12-24T07:00:00.000Z", name: "check_shipping_rates", label: "Cek ongkir", source: "kurir", isSimulated: false,
  sentence: "Ongkir ke 60281", unsent: null, reason: "Perlu ongkir.", decision: null, approval: null, state: "failed", problem: null, durationMs: 5, args: {}, output: null,
};
const run: Trace = {
  id: "r1", trigger: "customer_message", goal: "Menjawab pesan Yoga", status: "completed", plan: [], mandateVersion: 1, summary: null, error: null,
  startedAt: "2026-12-24T05:00:00.000Z", finishedAt: "2026-12-24T05:00:04.000Z", models: ["uji"], tokens: 0, files: [], events: [],
};
const showRuns = (runs: Trace[], isLoading = false) => textOf(markupOf(TracePanel, { runs, isLoading }));
const show = (change: Partial<ToolEvent>) => showRuns([{ ...run, events: [{ ...event, ...change }] }]);
const showDesk = (change: Partial<Trace> | null, isLoading = false) =>
  showStage({ customerId: "yoga", runs: change ? [{ ...run, ...change }] : [] }, { customerName: "Yoga", isLoading });

const failure = (code: string, message: string) => ({ code, message, retryable: false });

it("menyebut sebab kegagalan yang terjadi sebelum mesin kebijakan ditanya", () => {
  expect(show({ problem: failure("NOT_DELIVERABLE", "Cold brew hanya bisa dikirim instan.") })).toContain("Tidak berhasil: Cold brew hanya bisa dikirim instan.");
});

// Misalnya pesan yang ditulis agen sesudah ia menyerahkan percakapannya.
it("langkah yang tidak sempat dikerjakan tidak terlihat seperti sudah dikerjakan", () => {
  const events = [{ ...event, state: "running" as const, durationMs: null }];
  expect(showRuns([{ ...run, events }])).toContain("tidak dikerjakan");
  expect(showRuns([{ ...run, status: "running", finishedAt: null, events }])).toContain("sedang berjalan");
});

it("pekerjaan sebelumnya diringkas satu baris, walau perintah pemiliknya berakhir dengan titik", () => {
  const earlier: Trace = { ...run, id: "r0", trigger: "owner_mission", goal: "Tagih yang belum dibayar lebih dari 24 jam." };
  expect(showRuns([run, earlier])).toMatch(/Pukul 12\.00\s*: Tagih yang belum dibayar lebih dari 24 jam, selesai/);
});

it("menyebut penolakan kebijakan satu kali", () => {
  const reason = "Pelanggan ini diblokir.";
  const shown = show({ decision: { kind: "DENY", ruleId: "MND-MSG", reason, mandateVersion: 1 }, problem: failure("POLICY_DENIED", reason) });
  expect(shown.split(reason)).toHaveLength(2);
});

// Yang terkirim ada di ponsel pelanggan. Yang tertahan hanya bisa dibaca di sini.
it("balasan yang tertahan ditulis isinya", () => {
  expect(show({ unsent: "Siap, uangnya sudah kukirim." })).toMatch(/Isinya: “\s*Siap, uangnya sudah kukirim\.\s*”/);
  expect(show({})).not.toContain("Isinya");
});

describe("keputusan pemilik di Jejak", () => {
  const limit = "Di atas batas diskon otomatis 10%.";
  const decision = { kind: "REQUIRE_APPROVAL" as const, ruleId: "MND-DISC", reason: limit, mandateVersion: 1 };
  const approval = { status: "pending" as const, isQuestion: false, time: null, change: null, note: null };
  const showCard = (change: Partial<NonNullable<ToolEvent["approval"]>>, rest: Partial<ToolEvent> = {}) =>
    show({ decision, state: "done", approval: { ...approval, time: "14.02", ...change }, ...rest });

  it("yang menunggu tidak disebut sedang berjalan", () => {
    const events = [{ ...event, decision, state: "running" as const, durationMs: null, approval }];
    const shown = showRuns([{ ...run, status: "waiting_approval", finishedAt: null, events }]);
    expect(shown).toContain("Perlu restu");
    expect(shown).toContain(limit);
    expect(shown).toContain("menunggu pemilik");
    expect(shown).not.toContain("sedang berjalan");
  });

  it("yang disetujui menyebut jam dan ubahannya", () => {
    expect(showCard({ status: "approved" })).toMatch(/Direstui .*Disetujui pemilik pukul 14\.02\./);
    expect(showCard({ status: "edited_approved", change: "15%" })).toContain("Disetujui pemilik pukul 14.02, diubah jadi 15%.");
  });

  it("yang ditolak menyebut alasan pemilik, bukan kalimat untuk AI", () => {
    const problem = failure("REJECTED_BY_OWNER", "Pemilik menolak aksi ini. Jangan diulang.");
    const shown = showCard({ status: "rejected", note: "Harganya sudah pas" }, { state: "failed", problem });
    expect(shown).toMatch(/Ditolak .*Ditolak pemilik pukul 14\.02: Harganya sudah pas/);
    expect(shown).not.toContain("Jangan diulang");
  });

  it("pertanyaan disebut dijawab atau dilewati, bukan disetujui atau ditolak", () => {
    expect(showCard({ isQuestion: true, status: "pending" }, { state: "running" })).toContain("Perlu jawaban");
    expect(showCard({ isQuestion: true, status: "approved", change: "Boleh, pakai pita" })).toMatch(/Dijawab .*Jawaban pemilik pukul 14\.02: Boleh, pakai pita/);
    const skipped = showCard({ isQuestion: true, status: "rejected" }, { state: "failed", problem: failure("REJECTED_BY_OWNER", "Pemilik tidak menjawab.") });
    expect(skipped).toMatch(/Dilewati .*Dilewati pemilik pukul 14\.02\./);
    expect(skipped).not.toMatch(/Ditolak|Direstui/);
  });

  it("yang tidak sempat diputuskan tidak disebut sedang berjalan", () => {
    const events = (status: "expired" | "cancelled") => [{ ...event, decision, state: "running" as const, durationMs: null, approval: { ...approval, status, time: "14.32" } }];
    const expired = showRuns([{ ...run, status: "cancelled", events: events("expired") }]);
    expect(expired).toMatch(/Kedaluwarsa .*Tidak dijawab sampai pukul 14\.32\./);
    expect(expired).not.toContain("berjalan");
    expect(showRuns([{ ...run, status: "cancelled", events: events("cancelled") }])).toContain("Dibatalkan");
  });

  it("yang disetujui tetapi keadaannya sudah berubah menyebut sebabnya", () => {
    expect(showCard({ status: "approved" }, { state: "failed", problem: failure("STALE", "Keadaannya berubah.") })).toContain("Tidak berhasil: Keadaannya berubah.");
  });

  it("larangan aturan selalu di atas persetujuan pemilik", () => {
    const shown = showCard({ status: "approved" }, { decision: { kind: "DENY", ruleId: "INV-02", reason: "Melewati batas keras 30%.", mandateVersion: 1 }, state: "failed" });
    expect(shown).toContain("Dilarang aturan");
    expect(shown).toContain("Melewati batas keras 30%.");
  });
});

it("panggilan yang belum punya hasil hanya disebut sedang berjalan selama run-nya masih berjalan", () => {
  const events = [{ ...event, state: "running" as const, durationMs: null }];
  expect(showRuns([{ ...run, status: "running", finishedAt: null, events }])).toContain("sedang berjalan");
  expect(showRuns([{ ...run, status: "failed", events }])).not.toContain("sedang berjalan");
});

it("tidak menampilkan pesan teknis saat isian dari AI salah", () => {
  const shown = show({ problem: failure("INVALID_ARGS", "✖ Invalid input: expected string, received undefined") });
  expect(shown).not.toContain("Invalid input");
  expect(shown).toContain("dikembalikan ke AI");
});

it("menyebut sebab run yang gagal, dan tidak menyisakan kotak rencana yang kosong", () => {
  const failed = { ...run, status: "failed" as const, error: "jatah AI hari ini sudah habis" };
  expect(showRuns([failed])).toContain("jatah AI hari ini sudah habis");
  expect(markupOf(TracePanel, { runs: [failed], isLoading: false })).not.toContain("Rencana");
});

it("menyebut pemicu run yang sebenarnya", () => {
  expect(showRuns([run])).toContain("Pemicu Pesan pelanggan");
  expect(showRuns([{ ...run, trigger: "owner_mission" }])).toContain("Pemicu Perintahmu");
  expect(showRuns([{ ...run, trigger: "payment_event" }])).toContain("Pemicu Kabar pembayaran");
});

it("membedakan run lama dari jam mulainya", () => {
  expect(showRuns([run, { ...run, id: "r0", startedAt: "2026-12-24T04:41:00.000Z" }])).toContain("11.41");
});

it("tidak menyebut kosong selama isinya masih dibuka", () => {
  expect(showRuns([], true)).not.toContain("Belum ada");
  expect(showDesk(null, true)).not.toMatch(/Belum/);
  expect(showRuns([])).toContain("Belum ada yang dikerjakan");
  expect(showDesk(null)).toContain("Belum pernah memesan");
});

// Ringkasan ditulis saat run selesai. Pembayaran yang masuk sesudahnya tidak mengubahnya, jadi jamnya harus terlihat.
it("kabar di meja pemilik menyebut jam selesainya", () => {
  expect(showDesk({ summary: "Pesanan sudah ditagih." })).toContain("12.00");
});

it("kabar di meja pemilik membedakan yang selesai otomatis dari yang selesai dengan restunya", () => {
  const approval = { status: "approved" as const, isQuestion: false, time: "12.00", change: null, note: null };
  expect(showDesk({ events: [event] })).toContain("Dikerjakan otomatis");
  expect(showDesk({ events: [{ ...event, approval, state: "done", problem: null }] })).toContain("Selesai dengan restumu");
  expect(showDesk({ events: [{ ...event, approval, state: "failed", problem: { code: "PROVIDER_REJECTED", message: "", retryable: false } }] })).not.toContain("Selesai dengan restumu");
  expect(showDesk({ events: [{ ...event, approval: { ...approval, status: "rejected" } }] })).toContain("Dikerjakan otomatis");
});

it("run yang dihentikan menyebut sebabnya", () => {
  expect(showDesk({ status: "cancelled", error: "waktu restu habis" })).toContain("Restu berhenti karena waktu restu habis.");
});
