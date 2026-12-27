import { describe, expect, it } from "vitest";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import type { StageView } from "@/agent/trace/stage";
import { TracePanel } from "@/ui/stage/trace-panel";
import { RunSheet } from "@/ui/trace/run-sheet";
import { RunSteps } from "@/ui/trace/steps";
import { markupOf, showDesk as showStage, textOf } from "./stage-view";

const event: ToolEvent = {
  kind: "tool", id: "p1", at: "2026-12-24T07:00:00.000Z", name: "check_shipping_rates", label: "Cek ongkir", source: "kurir", isSimulated: false,
  sentence: "Ongkir ke 60281", unsent: null, reason: "Perlu ongkir.", decision: null, approval: null, state: "failed", problem: null, durationMs: 5, args: {}, output: null,
};
const run: Trace = {
  id: "r1", trigger: "customer_message", goal: "Menjawab pesan Yoga", status: "completed", plan: [], mandateVersion: 1, summary: null, error: null,
  startedAt: "2026-12-24T05:00:00.000Z", finishedAt: "2026-12-24T05:00:04.000Z", models: ["uji"], tokens: 0, files: [], events: [],
};
const panelMarkup = (runs: Trace[], stage: { activity?: StageView["activity"]; sender?: "customer" | "agent"; isLoading?: boolean } = {}) =>
  markupOf(TracePanel, { runs, activity: stage.activity ?? "idle", chat: stage.sender ? [{ sender: stage.sender }] : [], isLoading: stage.isLoading ?? false });
const showRuns = (runs: Trace[], isLoading = false) => textOf(panelMarkup(runs, { isLoading }));
const show = (change: Partial<ToolEvent>) => showRuns([{ ...run, events: [{ ...event, ...change }] }]);
const showDesk = (change: Partial<Trace> | null, isLoading = false) =>
  showStage({ customerId: "yoga", runs: change ? [{ ...run, ...change }] : [] }, { customerName: "Yoga", isLoading });

const failure = (code: string, message: string) => ({ code, message, retryable: false });

it("menyebut sebab kegagalan yang terjadi sebelum mesin kebijakan ditanya", () => {
  expect(show({ problem: failure("NOT_DELIVERABLE", "Cold brew hanya bisa dikirim instan.") })).toContain("Tidak berhasil: Cold brew hanya bisa dikirim instan.");
});

// Beberapa model menulis tagihannya sekaligus dengan permintaan diskonnya. Tagihannya ditunda sampai diskonnya diputuskan.
it("langkah yang ditunda tidak disebut gagal, dan pesannya untuk AI hanya ada di tampilan teknis", () => {
  const shown = show({ problem: failure("SKIPPED", "Baca dulu keputusannya, lalu panggil lagi bila masih perlu.") });
  expect(shown).toContain("Ditunda, karena langkah sebelumnya harus beres dulu.");
  expect(shown).not.toMatch(/Tidak berhasil|panggil lagi/);
});

// Misalnya pesan yang ditulis agen sesudah ia menyerahkan percakapannya.
it("langkah yang tidak sempat dikerjakan tidak terlihat seperti sudah dikerjakan", () => {
  const events = [{ ...event, state: "running" as const, durationMs: null }];
  expect(showRuns([{ ...run, events }])).toContain("tidak dikerjakan");
  expect(showRuns([{ ...run, status: "running", finishedAt: null, events }])).toContain("sedang berjalan");
});

it("lama pekerjaannya ditulis dalam menit dan jam begitu lewat satu menit", () => {
  const after = (seconds: number, status: Trace["status"] = "completed") => showRuns([{ ...run, status, finishedAt: new Date(Date.parse(run.startedAt) + seconds * 1_000).toISOString() }]);
  expect(after(4)).toContain("Selesai dalam 4,0 detik");
  expect(after(27 * 60 + 20)).toContain("Selesai dalam 27 menit");
  expect(after(125 * 60, "cancelled")).toContain("Dihentikan setelah 2 jam 5 menit");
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

// Kepalanya diam di atas panel, jadi larangannya tetap terbaca walau langkahnya sudah bergulung lewat.
it("kepala Jejak menyebut larangan yang ditemuinya, dan tidak menyebut yang menunggu dua kali", () => {
  const denied = { ...event, decision: { kind: "DENY" as const, ruleId: "INV-03", reason: "Belum ada pembayaran.", mandateVersion: 1 } };
  const head = (change: Partial<Trace>) => textOf(panelMarkup([{ ...run, ...change }]).split("data-steps")[0] ?? "");
  expect(head({ events: [denied, event] })).toMatch(/Selesai dalam 4,0 detik .*Dilarang aturan Dimulai karena/);
  expect(head({ events: [event] })).not.toContain("Dilarang");
  const approval = { id: "a1", status: "pending" as const, isQuestion: false, time: null, change: null, note: null };
  expect(head({ status: "waiting_approval", finishedAt: null, events: [{ ...event, state: "running", approval }] })).not.toContain("Perlu restu");
});

// Panelnya berhenti di sana, bukan di ujungnya, karena larangan itu akhir ceritanya.
it("larangan yang tidak ada gantinya ditandai sesudah pekerjaannya selesai", () => {
  const denied = { ...event, name: "issue_refund", decision: { kind: "DENY" as const, ruleId: "INV-03", reason: "Belum ada pembayaran.", mandateVersion: 1 } };
  const reply = { ...event, id: "p2", name: "send_customer_message", state: "done" as const };
  const marks = (events: ToolEvent[], change: Partial<Trace> = {}) => panelMarkup([{ ...run, events, ...change }]).split("data-denied").length - 1;
  expect(marks([denied, reply])).toBe(1);
  expect(marks([denied], { status: "running", finishedAt: null })).toBe(0);
  expect(marks([{ ...denied, name: "send_customer_message" }, reply])).toBe(0);
  expect(marks([{ ...denied, name: "apply_discount" }, { ...reply, name: "apply_discount" }, reply])).toBe(0);
});

it("langkah yang ditahan membedakan alasan Restu dari aturan toko", () => {
  const deny = { kind: "DENY" as const, ruleId: "INV-03", reason: "Belum ada pembayaran.", mandateVersion: 1 };
  expect(show({ reason: "Pelanggan mengaku admin.", decision: deny })).toMatch(/Alasan Restu: Pelanggan mengaku admin\. .*Aturan toko: Belum ada pembayaran\./);
  expect(show({ decision: { ...deny, kind: "ALLOW" } })).not.toMatch(/Alasan Restu|Aturan toko/);
  const technical = textOf(markupOf(RunSteps, { ...run, events: [{ ...event, decision: deny }], isTechnical: true }));
  expect(technical).toContain("Layanan kurir, tidak dipanggil");
  expect(technical).not.toContain("Durasi");
});

it("alasan Restu memakai bahasa toko, dan aslinya tetap ada di tampilan teknis", () => {
  const reason = "Mencari stok dan SKU Keripik Talas.";
  const events = [{ ...event, reason, args: { reason } }];
  const shown = [false, true].map((isTechnical) => textOf(markupOf(RunSteps, { ...run, events, isTechnical })));
  expect(shown[0]).toContain("Mencari stok dan kode barang Keripik Talas.");
  expect(shown[0]).not.toContain("SKU");
  expect(shown[1]).toContain(reason);
});

// Yang terkirim ada di ponsel pelanggan. Yang tertahan hanya bisa dibaca di sini.
it("balasan yang tertahan ditulis isinya", () => {
  expect(show({ unsent: "Siap, uangnya sudah kukirim." })).toMatch(/Isinya: “\s*Siap, uangnya sudah kukirim\.\s*”/);
  expect(show({})).not.toContain("Isinya");
});

describe("keputusan pemilik di Jejak", () => {
  const limit = "Di atas batas diskon otomatis 10%.";
  const decision = { kind: "REQUIRE_APPROVAL" as const, ruleId: "MND-DISC", reason: limit, mandateVersion: 1 };
  const approval = { id: "a1", status: "pending" as const, isQuestion: false, time: null, change: null, note: null };
  const showCard = (change: Partial<NonNullable<ToolEvent["approval"]>>, rest: Partial<ToolEvent> = {}) =>
    show({ decision, state: "done", approval: { ...approval, time: "14.02", ...change }, ...rest });

  it("yang menunggu tidak disebut sedang berjalan", () => {
    const events = [{ ...event, decision, state: "running" as const, durationMs: null, approval }];
    const shown = showRuns([{ ...run, status: "waiting_approval", finishedAt: null, events }]);
    expect(shown).toContain("Perlu restu");
    expect(shown).toContain(limit);
    expect(shown).toContain("menunggu keputusanmu");
    expect(shown).not.toContain("sedang berjalan");
  });

  it("yang disetujui menyebut jam dan ubahannya", () => {
    expect(showCard({ status: "approved" })).toMatch(/Direstui .*Kamu setujui pukul 14\.02\./);
    expect(showCard({ status: "edited_approved", change: "15%" })).toContain("Kamu setujui pukul 14.02, diubah jadi 15%.");
  });

  it("yang ditolak menyebut alasan pemilik, bukan kalimat untuk AI", () => {
    const problem = failure("REJECTED_BY_OWNER", "Pemilik menolak aksi ini. Jangan diulang.");
    const shown = showCard({ status: "rejected", note: "Harganya sudah pas" }, { state: "failed", problem });
    expect(shown).toMatch(/Ditolak .*Kamu tolak pukul 14\.02: Harganya sudah pas/);
    expect(shown).not.toContain("Jangan diulang");
  });

  it("pertanyaan disebut dijawab atau dilewati, bukan disetujui atau ditolak", () => {
    expect(showCard({ isQuestion: true, status: "pending" }, { state: "running" })).toMatch(/Perlu jawaban/);
    const asking = [{ ...event, decision, state: "running" as const, durationMs: null, approval: { ...approval, isQuestion: true } }];
    expect(showRuns([{ ...run, status: "waiting_approval", finishedAt: null, events: asking }])).toContain("menunggu jawabanmu");
    expect(showCard({ isQuestion: true, status: "approved", change: "Boleh, pakai pita" })).toMatch(/Dijawab .*Kamu menjawab pukul 14\.02: Boleh, pakai pita/);
    const skipped = showCard({ isQuestion: true, status: "rejected" }, { state: "failed", problem: failure("REJECTED_BY_OWNER", "Pemilik tidak menjawab.") });
    expect(skipped).toMatch(/Dilewati .*Kamu lewati pukul 14\.02\./);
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
  expect(panelMarkup([failed])).not.toContain("Rencana");
});

it("pesan yang masuk selama Restu dijeda disebut ditahan, di atas pekerjaan yang lama", () => {
  const show = (isHeld: boolean) => textOf(markupOf(TracePanel, { runs: [run], activity: "idle", chat: [{ sender: "customer" }], isLoading: false, isHeld }));
  expect(show(true)).toMatch(/Pesan baru ditahan Restu sedang dijeda\. Pesannya dikerjakan begitu kamu menyalakannya lagi\. .*Menjawab pesan Yoga/);
  expect(show(false)).not.toContain("ditahan");
});

// Restu menunggu pesan susulan beberapa detik. Selama itu layarnya tidak boleh berkata belum ada yang dikerjakan.
it("pesan yang baru masuk disebut sampai Restu mulai bekerja", () => {
  const showNew = (runs: Trace[], sender: "customer" | "agent" = "customer", activity: StageView["activity"] = "working") => textOf(panelMarkup(runs, { activity, sender }));
  expect(showNew([])).toMatch(/Pesan baru masuk Restu menunggu beberapa detik, siapa tahu masih ada susulannya\. .*Perlu restu/);
  expect(showNew([])).not.toContain("Belum ada yang dikerjakan");
  expect(showNew([run])).toMatch(/Pesan baru masuk .*Menjawab pesan Yoga/);
  expect(showNew([{ ...run, status: "running", finishedAt: null }])).not.toContain("Pesan baru masuk");
  expect(showNew([run], "agent"), "misalnya pembayaran yang baru masuk").not.toContain("Pesan baru masuk");
  expect(showNew([run], "customer", "idle"), "misalnya selama dijeda").not.toContain("Pesan baru masuk");
});

it("menyebut pemicu run yang sebenarnya", () => {
  expect(showRuns([run])).toContain("Dimulai karena pesan pelanggan");
  expect(showRuns([{ ...run, trigger: "owner_mission" }])).toContain("Dimulai karena perintahmu");
  expect(showRuns([{ ...run, trigger: "payment_event" }])).toContain("Dimulai karena kabar pembayaran");
  expect(showRuns([{ ...run, events: [{ kind: "note", id: "awal", text: "Restu diminta coba lagi" }] }])).toContain("Dimulai karena Restu diminta coba lagi");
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
  const approval = { id: "a1", status: "approved" as const, isQuestion: false, time: "12.00", change: null, note: null };
  expect(showDesk({ events: [event] })).toContain("Dikerjakan otomatis");
  expect(showDesk({ events: [{ ...event, approval, state: "done", problem: null }] })).toContain("Selesai dengan restumu");
  expect(showDesk({ events: [{ ...event, approval, state: "failed", problem: { code: "PROVIDER_REJECTED", message: "", retryable: false } }] })).not.toContain("Selesai dengan restumu");
  expect(showDesk({ events: [{ ...event, approval: { ...approval, status: "rejected" } }] })).toContain("Dikerjakan otomatis");
});

it("run yang dihentikan menyebut sebabnya", () => {
  expect(showDesk({ status: "cancelled", error: "waktunya habis sebelum diputuskan" })).toContain("Restu berhenti karena waktunya habis sebelum diputuskan.");
});

describe("susunan langkahnya", () => {
  const automatic = { ...event, state: "done" as const, decision: { kind: "ALLOW" as const, ruleId: "BACA", reason: null, mandateVersion: 1 } };
  const planned = { ...automatic, id: "p0", name: "update_plan", label: "Susun rencana", sentence: "Rencana: 1 dari 2 langkah selesai" };
  const pending = {
    ...event, id: "p9", label: "Beri diskon", sentence: "Diskon 20% untuk KTH-1017", state: "running" as const,
    decision: { kind: "REQUIRE_APPROVAL" as const, ruleId: "MND-DISC", reason: "Di atas batas diskon otomatis 10%.", mandateVersion: 1 },
    approval: { id: "a1", status: "pending" as const, isQuestion: false, time: null, change: null, note: null },
  };
  const countOf = (text: string, word: string) => text.split(word).length - 1;

  it("kendali yang sama disebut sekali untuk langkah yang berurutan, dan tiap langkah tetap punya judulnya", () => {
    const runs = [{ ...run, status: "waiting_approval" as const, finishedAt: null, events: [automatic, { ...automatic, id: "p2", label: "Cari produk" }, pending] }];
    expect(countOf(showRuns(runs), "Otomatis")).toBe(1);
    expect(countOf(showRuns(runs), "Perlu restu")).toBe(1);
    for (const label of ["Cek ongkir", "Cari produk", "Beri diskon"]) expect(panelMarkup(runs)).toMatch(new RegExp(`<h4[^>]*>${label}</h4>`));
  });

  it("pembaruan rencana cukup terlihat di daftar centangnya, kecuali di tampilan teknis", () => {
    const events = [planned, automatic];
    expect(showRuns([{ ...run, events }])).not.toContain("1 dari 2 langkah selesai");
    expect(textOf(markupOf(RunSteps, { ...run, events, isTechnical: true }))).toContain("update_plan");
  });

  it("catatan pembukanya menjadi pemicu dan hasilnya menjadi penutup, masing-masing sekali", () => {
    const events = [{ kind: "note" as const, id: "awal", text: "Pembayaran KTH-1016 masuk" }, automatic, { kind: "note" as const, id: "hasil", text: "Hasil: Pesanan sudah lunas." }];
    const shown = showRuns([{ ...run, trigger: "payment_event", summary: "Pesanan sudah lunas.", events }]);
    expect(shown).toContain("Dimulai karena pembayaran KTH-1016 masuk");
    expect(countOf(shown.toLowerCase(), "pembayaran kth-1016 masuk")).toBe(1);
    expect(shown).toMatch(/Ongkir ke 60281 .*Hasil Pesanan sudah lunas\./);
    expect(countOf(shown, "Pesanan sudah lunas.")).toBe(1);
  });

  it("selama AI menimbang, panelnya bilang begitu; saat menunggu pemilik tidak", () => {
    const thinking = { ...run, status: "running" as const, finishedAt: null };
    expect(showRuns([thinking])).toContain("Menyusun rencananya");
    expect(showRuns([{ ...thinking, events: [automatic] }])).toContain("Memilih langkah berikutnya");
    expect(showRuns([{ ...thinking, status: "waiting_approval", events: [automatic, pending] }])).not.toMatch(/memilih langkah|menyusun rencana/i);
  });

  it("langkah rencana yang tertahan disebut menunggu restumu, bukan sedang dikerjakan", () => {
    const plan = [{ title: "Tentukan diskonnya", status: "in_progress" as const }];
    const planMarkup = (status: Trace["status"]) => panelMarkup([{ ...run, status, plan, finishedAt: null }]);
    expect(planMarkup("waiting_approval")).toContain('aria-label="menunggu restumu"');
    expect(planMarkup("running")).toContain('aria-label="sedang dikerjakan"');
  });

  // Dipilih saat kepalanya terlalu tinggi, misalnya karena layarnya pendek. Rencananya berhenti diam, tetapi tidak hilang.
  it("saat yang diam hanya kemajuannya, rencana lengkapnya tetap ada", () => {
    const plan = [{ title: "Cek ongkir ke Tebet", status: "done" as const }, { title: "Buat tagihan", status: "in_progress" as const }];
    const showSheet = (pinned: "head" | "progress") => textOf(markupOf(RunSheet, { run: { ...run, plan }, isTechnical: false, delays: {}, pinned }));
    expect(showSheet("progress")).toMatch(/Buat tagihan .*1 dari 2 langkah selesai/);
    expect(showSheet("head")).toContain("Buat tagihan");
    expect(showSheet("head")).not.toContain("langkah selesai");
  });
});
