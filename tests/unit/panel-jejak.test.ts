import { describe, expect, it } from "vitest";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import type { StageView } from "@/agent/trace/stage";
import { RunFacts } from "@/ui/trace/run";
import { RunSteps } from "@/ui/trace/steps";
import { calmStage, markupOf, restuMarkup, showDesk as showStage, showNews, showRestu, textOf } from "./stage-view";

const event: ToolEvent = {
  kind: "tool", id: "p1", at: "2026-12-24T07:00:00.000Z", name: "check_shipping_rates", label: "Cek ongkir", source: "kurir", isSimulated: false,
  sentence: "Ongkir ke 60281", unsent: null, reason: "Perlu ongkir.", decision: null, approval: null, state: "failed", problem: null, durationMs: 5, args: {}, output: null,
};
const run: Trace = {
  id: "r1", trigger: "customer_message", goal: "Menjawab pesan Yoga", status: "completed", plan: [], mandateVersion: 1, summary: null, error: null,
  startedAt: "2026-12-24T05:00:00.000Z", finishedAt: "2026-12-24T05:00:04.000Z", models: ["uji"], tokens: 0, files: [], events: [],
};
const now = { status: "running", finishedAt: null } as const;
const waiting = { status: "waiting_approval", finishedAt: null } as const;
const failure = (code: string, message: string) => ({ code, message, retryable: false });
const countOf = (text: string, word: string) => text.split(word).length - 1;

const stepsMarkup = (change: Partial<Trace>, look: { isBrief?: boolean; isTechnical?: boolean } = {}) => markupOf(RunSteps, { ...run, ...change, ...look });
const showSteps = (...input: Parameters<typeof stepsMarkup>) => textOf(stepsMarkup(...input));
const headOf = (change: Partial<Trace>, isTechnical = false) => textOf(markupOf(RunFacts, { ...run, ...change, isTechnical }));

// Langkahnya punya dua bentuk: satu baris di Panggung, dan lengkap di halaman Jejak. Yang penting terbaca di keduanya.
describe.each([["ringkas, di Panggung", true], ["lengkap, di halaman Jejak", false]])("langkah %s", (_place, isBrief) => {
  const showRun = (change: Partial<Trace>) => showSteps(change, { isBrief });
  const show = (change: Partial<ToolEvent>, rest: Partial<Trace> = {}) => showRun({ events: [{ ...event, ...change }], ...rest });

  it("menyebut sebab kegagalan yang terjadi sebelum mesin kebijakan ditanya", () => {
    expect(show({ problem: failure("NOT_DELIVERABLE", "Cold brew hanya bisa dikirim instan.") })).toContain("Tidak berhasil: Cold brew hanya bisa dikirim instan.");
  });

  // Beberapa model menulis tagihannya sekaligus dengan permintaan diskonnya. Tagihannya ditunda sampai diskonnya diputuskan.
  it("yang ditunda tidak disebut gagal", () => {
    const shown = show({ problem: failure("SKIPPED", "Baca dulu keputusannya, lalu panggil lagi bila masih perlu.") });
    expect(shown).toContain("Ditunda, karena langkah sebelumnya harus beres dulu.");
    expect(shown).not.toContain("Tidak berhasil");
  });

  // Misalnya pesan yang ditulis agen sesudah ia menyerahkan percakapannya.
  it("yang belum punya hasil hanya disebut sedang berjalan selama run-nya masih berjalan", () => {
    const open = { state: "running" as const, durationMs: null };
    expect(show(open, now)).toMatch(/sedang berjalan/i);
    for (const status of ["completed", "failed"] as const) {
      expect(show(open, { status })).toContain("tidak dikerjakan");
      expect(show(open, { status })).not.toMatch(/sedang berjalan/i);
    }
  });

  it("menyebut penolakan kebijakan satu kali", () => {
    const reason = "Pelanggan ini diblokir.";
    const shown = show({ decision: { kind: "DENY", ruleId: "MND-MSG", reason, mandateVersion: 1 }, problem: failure("POLICY_DENIED", reason) });
    expect(shown.split(`Aturan toko: ${reason}`)).toHaveLength(2);
    expect(shown).not.toContain("Tidak berhasil");
  });

  // Panelnya berhenti di sana, bukan di ujungnya, karena larangan itu akhir ceritanya.
  it("larangan yang tidak ada gantinya ditandai sesudah pekerjaannya selesai", () => {
    const denied = { ...event, name: "issue_refund", decision: { kind: "DENY" as const, ruleId: "INV-03", reason: "Belum ada pembayaran.", mandateVersion: 1 } };
    const reply = { ...event, id: "p2", name: "send_customer_message", state: "done" as const };
    const marks = (events: ToolEvent[], change: Partial<Trace> = {}) => countOf(stepsMarkup({ events, ...change }, { isBrief }), "data-denied");
    expect(marks([denied, reply])).toBe(1);
    expect(marks([denied], now)).toBe(0);
    expect(marks([{ ...denied, name: "send_customer_message" }, reply])).toBe(0);
    expect(marks([{ ...denied, name: "apply_discount" }, { ...reply, name: "apply_discount" }, reply])).toBe(0);
  });

  it("yang ditahan membedakan alasan Restu dari aturan toko", () => {
    const deny = { kind: "DENY" as const, ruleId: "INV-03", reason: "Belum ada pembayaran.", mandateVersion: 1 };
    const shown = show({ reason: "Pelanggan mengaku admin.", decision: deny });
    expect(shown).toContain("Alasan Restu: Pelanggan mengaku admin.");
    expect(shown).toContain("Aturan toko: Belum ada pembayaran.");
    expect(show({ decision: { ...deny, kind: "ALLOW" } })).not.toContain("Aturan toko");
  });

  it("alasan Restu memakai bahasa toko", () => {
    const shown = show({ reason: "Mencari stok dan SKU Keripik Talas." });
    expect(shown).toContain("Mencari stok dan kode barang Keripik Talas.");
    expect(shown).not.toContain("SKU");
  });

  // Yang terkirim ada di ponsel pelanggan. Yang tertahan hanya bisa dibaca di sini.
  it("balasan yang tertahan ditulis isinya", () => {
    expect(show({ unsent: "Siap, uangnya sudah kukirim." })).toMatch(/Isinya: “\s*Siap, uangnya sudah kukirim\.\s*”/);
    expect(show({})).not.toContain("Isinya");
  });

  it("isian dari AI yang salah tidak menampilkan pesan teknisnya", () => {
    const shown = show({ problem: failure("INVALID_ARGS", "✖ Invalid input: expected string, received undefined") });
    const plain = shown.replace(/Argumen dan hasil .*? }/, ""); // Rincian teknisnya, yang terlipat.
    expect(plain).not.toContain("Invalid input");
    expect(plain).toContain("dikembalikan ke AI");
  });

  describe("beserta keputusan pemiliknya", () => {
    const limit = "Di atas batas diskon otomatis 10%.";
    const decision = { kind: "REQUIRE_APPROVAL" as const, ruleId: "MND-DISC", reason: limit, mandateVersion: 1 };
    const approval = { id: "a1", status: "pending" as const, isQuestion: false, time: null, change: null, note: null };
    const asking = { decision, state: "running" as const, durationMs: null, approval };
    const showCard = (change: Partial<NonNullable<ToolEvent["approval"]>>, rest: Partial<ToolEvent> = {}) => show({ decision, state: "done", approval: { ...approval, time: "14.02", ...change }, ...rest });

    it("yang menunggu tidak disebut sedang berjalan", () => {
      const shown = show(asking, waiting);
      for (const text of ["Perlu restu", limit, "menunggu keputusanmu"]) expect(shown).toContain(text);
      expect(shown).not.toMatch(/sedang berjalan/i);
    });

    it("yang disetujui menyebut jam dan ubahannya", () => {
      expect(showCard({ status: "approved" })).toMatch(/Direstui .*Kamu setujui pukul 14\.02\./);
      expect(showCard({ status: "edited_approved", change: "15%" })).toContain("Kamu setujui pukul 14.02, diubah jadi 15%.");
    });

    it("yang ditolak menyebut alasan pemilik, bukan kalimat untuk AI", () => {
      const problem = failure("REJECTED_BY_OWNER", "Pemilik menolak aksi ini. Jangan diulang.");
      const shown = showCard({ status: "rejected", note: "Harganya sudah pas" }, { state: "failed", problem });
      expect(shown).toMatch(/Ditolak .*Kamu tolak pukul 14\.02: Harganya sudah pas/);
      expect(shown).not.toContain("Tidak berhasil");
    });

    it("pertanyaan disebut dijawab atau dilewati, bukan disetujui atau ditolak", () => {
      expect(showCard({ isQuestion: true, status: "pending" }, { state: "running" })).toMatch(/Perlu jawaban/);
      expect(show({ ...asking, approval: { ...approval, isQuestion: true } }, waiting)).toContain("menunggu jawabanmu");
      expect(showCard({ isQuestion: true, status: "approved", change: "Boleh, pakai pita" })).toMatch(/Dijawab .*Kamu menjawab pukul 14\.02: Boleh, pakai pita/);
      const skipped = showCard({ isQuestion: true, status: "rejected" }, { state: "failed", problem: failure("REJECTED_BY_OWNER", "Pemilik tidak menjawab.") });
      expect(skipped).toMatch(/Dilewati .*Kamu lewati pukul 14\.02\./);
      expect(skipped).not.toMatch(/Ditolak|Direstui/);
    });

    it("yang tidak sempat diputuskan tidak disebut sedang berjalan", () => {
      const closed = (status: "expired" | "cancelled") => show({ ...asking, approval: { ...approval, status, time: "14.32" } }, { status: "cancelled" });
      expect(closed("expired")).toMatch(/Kedaluwarsa .*Tidak dijawab sampai pukul 14\.32\./);
      expect(closed("expired")).not.toMatch(/sedang berjalan/i);
      expect(closed("cancelled")).toContain("Dibatalkan");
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

  describe("susunannya", () => {
    const automatic = { ...event, state: "done" as const, decision: { kind: "ALLOW" as const, ruleId: "BACA", reason: null, mandateVersion: 1 } };
    const planned = { ...automatic, id: "p0", name: "update_plan", label: "Susun rencana", sentence: "Rencana: 1 dari 2 langkah selesai" };
    const pending = {
      ...event, id: "p9", label: "Beri diskon", sentence: "Diskon 20% untuk KTH-1017", state: "running" as const,
      decision: { kind: "REQUIRE_APPROVAL" as const, ruleId: "MND-DISC", reason: "Di atas batas diskon otomatis 10%.", mandateVersion: 1 },
      approval: { id: "a1", status: "pending" as const, isQuestion: false, time: null, change: null, note: null },
    };

    it("kendali yang sama disebut sekali untuk langkah yang berurutan", () => {
      const shown = showRun({ ...waiting, events: [automatic, { ...automatic, id: "p2", label: "Cari produk" }, pending] });
      expect(countOf(shown, "Otomatis")).toBe(1);
      expect(countOf(shown, "Perlu restu")).toBe(1);
    });

    it("pembaruan rencana cukup terlihat di daftar centangnya", () => {
      expect(showRun({ events: [planned, automatic] })).not.toContain("1 dari 2 langkah selesai");
    });

    it("catatan pembuka dan penutupnya tidak ditulis dua kali", () => {
      const events = [{ kind: "note" as const, id: "awal", text: "Pembayaran KTH-1016 masuk" }, automatic, { kind: "note" as const, id: "hasil", text: "Hasil: Pesanan sudah lunas." }];
      const shown = showRun({ trigger: "payment_event", summary: "Pesanan sudah lunas.", events });
      expect(shown).not.toContain("Pembayaran KTH-1016 masuk"); // Sudah menjadi pemicu di kepala Jejaknya.
      expect(shown).toMatch(/Ongkir ke 60281 .*Hasil Pesanan sudah lunas\./);
      expect(countOf(shown, "Pesanan sudah lunas.")).toBe(1);
    });

    it("selama AI menimbang, panelnya bilang begitu; saat menunggu pemilik tidak", () => {
      expect(showRun(now)).toContain("Menyusun rencananya");
      expect(showRun({ ...now, events: [automatic] })).toContain("Memilih langkah berikutnya");
      expect(showRun({ ...waiting, events: [automatic, pending] })).not.toMatch(/memilih langkah|menyusun rencana/i);
    });
  });
});

describe("tampilan teknis di halaman Jejak", () => {
  const show = (change: Partial<ToolEvent>) => showSteps({ events: [{ ...event, ...change }] }, { isTechnical: true });

  it("menyebut layanan yang tidak dipanggil karena ditolak aturan", () => {
    const shown = show({ decision: { kind: "DENY", ruleId: "INV-03", reason: "Belum ada pembayaran.", mandateVersion: 1 } });
    expect(shown).toContain("Layanan kurir, tidak dipanggil");
    expect(shown).not.toContain("Durasi");
  });

  it("memuat yang tidak ditulis untuk pemilik: alasan aslinya, pembaruan rencananya, dan judul tiap langkah", () => {
    const reason = "Mencari stok dan SKU Keripik Talas.";
    expect(show({ reason, args: { reason } })).toContain(reason);
    expect(show({ name: "update_plan" })).toContain("update_plan");
    expect(stepsMarkup({ events: [event] })).toMatch(/<h4[^>]*>Cek ongkir<\/h4>/);
  });

  it("alasan yang tidak ditahan aturan tidak perlu diberi nama di bentuk lengkapnya", () => {
    expect(showSteps({ events: [event] })).not.toContain("Alasan Restu");
  });
});

describe("kepala Jejak", () => {
  it("menyebut larangan yang ditemuinya, dan tidak menyebut yang menunggu dua kali", () => {
    const denied = { ...event, decision: { kind: "DENY" as const, ruleId: "INV-03", reason: "Belum ada pembayaran.", mandateVersion: 1 } };
    expect(headOf({ events: [denied, event] })).toMatch(/Selesai dalam 4,0 detik .*Dilarang aturan Dimulai karena/);
    expect(headOf({ events: [event] })).not.toContain("Dilarang");
    const approval = { id: "a1", status: "pending" as const, isQuestion: false, time: null, change: null, note: null };
    expect(headOf({ ...waiting, events: [{ ...event, state: "running", approval }] })).not.toContain("Perlu restu");
  });

  it("menyebut pemicu run yang sebenarnya, dan sebab run yang gagal", () => {
    expect(headOf({})).toContain("Dimulai karena pesan pelanggan");
    expect(headOf({ trigger: "owner_mission" })).toContain("Dimulai karena perintahmu");
    expect(headOf({ trigger: "payment_event" })).toContain("Dimulai karena kabar pembayaran");
    expect(headOf({ events: [{ kind: "note", id: "awal", text: "Restu diminta coba lagi" }] })).toContain("Dimulai karena Restu diminta coba lagi");
    expect(headOf({ status: "failed", error: "jatah AI hari ini sudah habis" })).toContain("jatah AI hari ini sudah habis");
  });
});

describe("kertas Restu di Panggung", () => {
  const show = (runs: Trace[], change: Partial<StageView> = {}, isLoading = false) => showRestu({ runs, ...change }, { customerName: "Yoga Pratama", isLoading });
  const written = (sender: "customer" | "agent") => [{ id: "m1", sender, text: "Halo", picture: null, time: "12.00" }];

  it("lama pekerjaannya ditulis dalam menit dan jam begitu lewat satu menit", () => {
    const after = (seconds: number, status: Trace["status"] = "completed") => show([{ ...run, status, finishedAt: new Date(Date.parse(run.startedAt) + seconds * 1_000).toISOString() }]);
    expect(after(4)).toMatch(/Selesai dalam 4,0\sdetik/);
    expect(after(27 * 60 + 20)).toMatch(/Selesai dalam 27\smenit/);
    expect(after(125 * 60, "cancelled")).toMatch(/Dihentikan setelah 2\sjam 5\smenit/);
  });

  it("hanya pekerjaan terakhirnya, dengan jalan ke Jejak lengkapnya begitu selesai", () => {
    const earlier: Trace = { ...run, id: "r0", trigger: "owner_mission", goal: "Tagih yang belum dibayar." };
    expect(show([run, earlier])).toContain("Menjawab pesan Yoga");
    expect(show([run, earlier])).not.toContain("Tagih yang belum dibayar");
    expect(restuMarkup({ runs: [run] })).toContain('href="/jejak/r1"');
    expect(restuMarkup({ runs: [{ ...run, ...now }] })).not.toContain("/jejak/");
    expect(restuMarkup({ runs: [run] }, { isReplay: true }), "Mode Tur tidak punya halamannya").not.toContain("/jejak/");
  });

  // Ringkasan untuk pelanggan ditulis Restu untuk pemilik. Yang sampai ke pelanggan sudah terbaca di ponselnya.
  it("laporannya hanya ditulis untuk perintah pemilik", () => {
    expect(show([{ ...run, summary: "Pesanan dibuat." }])).not.toContain("Pesanan dibuat.");
    expect(show([{ ...run, trigger: "owner_mission", summary: "Dua pengingat terkirim." }])).toContain("Hasil Dua pengingat terkirim.");
  });

  // Restu menunggu pesan susulan beberapa detik. Selama itu pekerjaan lamanya bukan jawaban untuk pesan yang baru.
  it("pesan yang baru masuk disebut sampai Restu mulai bekerja", () => {
    const showNew = (runs: Trace[], sender: "customer" | "agent" = "customer", activity: StageView["activity"] = "working") => show(runs, { activity, chat: written(sender) });
    expect(showNew([])).toMatch(/Pesannya masuk\. Kutunggu sebentar, siapa tahu masih ada susulan\. .*Membaca pesannya/);
    expect(showNew([run])).toContain("Membaca pesannya");
    expect(showNew([run])).not.toContain("Menjawab pesan Yoga");
    expect(showNew([{ ...run, ...now }])).not.toContain("Membaca pesannya");
    expect(showNew([run], "agent"), "misalnya pembayaran yang baru masuk").not.toContain("Membaca pesannya");
    expect(showNew([run], "customer", "idle"), "misalnya selama dijeda").not.toContain("Membaca pesannya");
  });

  it("pesan yang masuk selama Restu dijeda disebut ditahan, tanpa memamerkan pekerjaan yang lama", () => {
    const agent = { ...calmStage.agent, isPaused: true };
    const held = { agent, conversation: { ...calmStage.conversation!, unanswered: ["Halo"] } };
    expect(show([run], held)).toContain("pesan Yoga kutahan dulu");
    expect(show([run], held)).not.toContain("Menjawab pesan Yoga");
    expect(show([run], { agent })).toContain("Menjawab pesan Yoga");
    // Yang dihentikan Jeda tetap tampil: di situ terlihat ia berhenti sebelum langkah berikutnya.
    expect(show([{ ...run, status: "cancelled" }], held)).toMatch(/Aku berhenti di tengah jalan\..*Menjawab pesan Yoga Dihentikan/);
  });

  it("tidak menyebut kosong selama isinya masih dibuka", () => {
    const empty = "Tiap langkahku nanti tercetak di sini";
    expect(show([])).toContain(empty);
    expect(show([], {}, true)).not.toContain(empty);
    expect(show([], {}, true)).toContain("Sebentar, kubuka dulu catatan Yoga.");
  });

  describe("rencananya", () => {
    const plan = [{ title: "Cek ongkir ke Tebet", status: "done" as const }, { title: "Buat tagihan", status: "in_progress" as const }];
    const planIn = (change: Partial<Trace>) => restuMarkup({ runs: [{ ...run, plan, ...change }] });

    it("di percakapan cukup disebut sampai dibuka, sedangkan perintah pemilik langsung memperlihatkan kemajuannya", () => {
      expect(textOf(planIn({}))).toMatch(/Rencananya 2 langkah .*Buat tagihan/);
      expect(textOf(planIn({}))).not.toContain("langkah selesai");
      expect(planIn({})).toMatch(/<details(?![^>]*open)[^>]*><summary[^>]*>(?:(?!<\/summary>).)*Rencananya/);
      expect(planIn({ trigger: "owner_mission" })).toMatch(/<details open=""[^>]*><summary[^>]*>(?:(?!<\/summary>).)*1 dari 2 langkah selesai/);
      expect(textOf(planIn({ plan: [] }))).not.toMatch(/Rencana|langkah selesai/);
    });

    // Model cadangan sering menulis rencana tanpa pernah mencentangnya.
    it.each([
      ["sesudah pekerjaannya berakhir", {}],
      ["selagi menunggu restu", waiting],
    ])("yang tidak pernah dicentang tidak disebut belum dikerjakan %s", (_case, state) => {
      const untold = plan.map((step, index) => ({ ...step, status: index === 0 ? ("in_progress" as const) : ("pending" as const) }));
      const html = planIn({ ...state, trigger: "owner_mission", plan: untold });
      expect(textOf(html)).toMatch(/Rencananya 2 langkah .*Cek ongkir ke Tebet .*Buat tagihan/);
      expect(html).not.toMatch(/0 dari|belum dikerjakan|sedang dikerjakan/);
      expect(textOf(planIn({ ...now, trigger: "owner_mission", plan: untold }))).toContain("0 dari 2 langkah selesai");
    });

    it("yang tertahan disebut menunggu restumu, bukan sedang dikerjakan", () => {
      expect(planIn(waiting)).toContain('aria-label="menunggu restumu"');
      expect(planIn(now)).toContain('aria-label="sedang dikerjakan"');
    });
  });
});

// Kabar yang sama tampil di halaman Percakapan.
describe("kabar satu pekerjaan", () => {
  const show = (change: Partial<Trace>) => showNews({ customerId: "yoga", runs: [{ ...run, ...change }] }, "Yoga");

  // Ringkasan ditulis saat run selesai. Pembayaran yang masuk sesudahnya tidak mengubahnya, jadi jamnya harus terlihat.
  it("menyebut jam selesainya", () => {
    expect(show({ summary: "Pesanan sudah ditagih." })).toContain("12.00");
  });

  it("membedakan yang selesai otomatis dari yang selesai dengan restunya", () => {
    const approval = { id: "a1", status: "approved" as const, isQuestion: false, time: "12.00", change: null, note: null };
    expect(show({ events: [event] })).toContain("Dikerjakan otomatis");
    expect(show({ events: [{ ...event, approval, state: "done", problem: null }] })).toContain("Selesai dengan restumu");
    expect(show({ events: [{ ...event, approval, state: "failed", problem: failure("PROVIDER_REJECTED", "") }] })).not.toContain("Selesai dengan restumu");
    expect(show({ events: [{ ...event, approval: { ...approval, status: "rejected" } }] })).toContain("Dikerjakan otomatis");
  });

  it("yang dihentikan menyebut sebabnya, juga di sisi pemilik di Panggung", () => {
    const stopped = { status: "cancelled", error: "waktunya habis sebelum diputuskan" } as const;
    const text = "Restu berhenti karena waktunya habis sebelum diputuskan.";
    expect(show(stopped)).toContain(text);
    expect(showStage({ runs: [{ ...run, ...stopped }] })).toContain(text);
  });
});
