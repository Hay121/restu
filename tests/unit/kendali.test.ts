import { describe, expect, it } from "vitest";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import type { StageView } from "@/agent/trace/stage";
import { AgentSwitch } from "@/ui/stage/agent-switch";
import { CallBar } from "@/ui/stage/call-bar";
import { Phone } from "@/ui/stage/phone";
import { holderOf } from "@/ui/stage/restu-says";
import { pausedNote } from "@/ui/stage/sentences";
import { TabBar } from "@/ui/stage/tab-bar";
import { isTooQuiet, quietFor } from "@/ui/stage/use-stage";
import { calmStage, deskMarkup, markupOf, showDesk, textOf } from "./stage-view";

const run = (change: Partial<Trace>): Trace => ({
  id: "r1", trigger: "customer_message", goal: "Menjawab pesan Dimas", status: "completed", plan: [], mandateVersion: 1, summary: null, error: null,
  startedAt: "2026-12-24T05:00:00.000Z", finishedAt: "2026-12-24T05:00:04.000Z", models: ["uji"], tokens: 0, files: [], events: [], ...change,
});
const toolEvent = (change: Partial<ToolEvent>): ToolEvent => ({
  kind: "tool", id: "p1", at: "2026-12-24T07:00:00.000Z", name: "apply_discount", label: "Beri diskon", source: "basis data", isSimulated: false, sentence: "Diskon 20% untuk KTH-1016", unsent: null, reason: null,
  decision: null, approval: null, state: "running", problem: null, durationMs: null, args: {}, output: null, ...change,
});
const paused = { isPaused: true, blownBecause: null, level: "mandat" } as const;
const conversation = (change: Partial<NonNullable<StageView["conversation"]>>) => ({ id: "c1", isBlocked: false, isTakenOver: false, unanswered: [], openTask: null, ...change });

describe("status agen", () => {
  const pausing = { isSending: false, problem: null, setProblem: () => {}, run: async () => true };
  const show = (agent: StageView["agent"]) => textOf(markupOf(AgentSwitch, { agent, act: async () => null, pausing, className: "" }));

  it.each([
    ["pantau", "Mode Pantau"],
    ["dampingi", "Mode Dampingi"],
    ["mandat", "Mode Mandat"],
  ] as const)("menyebut tingkat %s dan menawarkan Jeda", (level, label) => {
    const shown = show({ isPaused: false, blownBecause: null, level });
    expect(shown).toContain(`Status Restu: ${label} Atur Batas Kuasa Jeda`);
    expect(shown).not.toContain("Nyalakan lagi");
  });

  it("selama dijeda, yang ditawarkan menyalakannya lagi", () => {
    const shown = show(paused);
    expect(shown).toContain("Status Restu: Dijeda Atur Batas Kuasa Nyalakan lagi");
    expect(shown).not.toContain("Mode Mandat");
    expect(shown).not.toContain("mulai lagi dari nol");
  });

  it("bila yang menjeda sekring, sebabnya disebut di kabarnya dan sebelum dinyalakan lagi", () => {
    const blownBecause = "Refund otomatis hari ini sudah 5 kali.";
    expect(pausedNote({ ...paused, blownBecause })).toBe(`Sekring putus, jadi Restu berhenti di seluruh toko. ${blownBecause}`);
    expect(pausedNote(paused)).toBe("Restu dijeda. Tidak ada aksi yang berjalan sampai kamu menyalakannya lagi.");
    expect(show({ ...paused, blownBecause })).toContain(`${blownBecause} Kalau kamu nyalakan, hitungannya mulai lagi dari nol.`);
  });
});

describe("siapa yang memegang percakapan", () => {
  it.each<[string, Partial<StageView>, string]>([
    ["tenang", {}, "ditangani Restu"],
    ["agen bekerja", { activity: "working" }, "Restu sedang bekerja"],
    ["kartu menunggu", { activity: "waiting" }, "menunggu restumu"],
    ["gagal", { activity: "stuck" }, "belum selesai"],
    ["dijeda", { agent: paused }, "Restu dijeda"],
    ["dijeda selagi bekerja", { activity: "stopping", agent: paused }, "Restu sedang berhenti"],
    ["diambil alih", { conversation: conversation({ isTakenOver: true }) }, "kamu yang melayani"],
    ["diambil alih selagi dijeda", { conversation: conversation({ isTakenOver: true }), agent: paused }, "kamu yang melayani"],
    ["diblokir", { conversation: conversation({ isBlocked: true }) }, "kamu blokir, jadi Restu tidak membalas"],
    ["diblokir selagi kartunya menunggu", { conversation: conversation({ isBlocked: true }), activity: "waiting" }, "menunggu restumu"],
    ["belum pernah menulis", { conversation: null }, "belum pernah menulis"],
  ])("%s", (_case, change, text) => {
    expect(showDesk(change)).toContain(`Dimas Aryo: ${text}`);
  });

  it("kartu yang menunggu milik pelanggan itu menyebut pertanyaannya, milik orang lain tidak", () => {
    const question = { status: "pending", isQuestion: true, isProposal: false, customerId: "dimas" } as StageView["approvals"][number];
    const holder = (approvals: StageView["approvals"]) => holderOf({ ...calmStage, activity: "waiting", approvals }, undefined, "Dimas Aryo");
    expect(holder([question])).toBe("Dimas Aryo: menunggu jawabanmu");
    expect(holder([{ ...question, customerId: "yoga" }])).toBe("Dimas Aryo: menunggu restumu");
  });

  it("tombolnya mengikuti siapa yang memegang, dan yang tidak melihat layar tahu percakapan siapa", () => {
    expect(showDesk()).toContain("Ambil alih percakapan Dimas Aryo");
    expect(showDesk()).toContain("Ambil alih");
    expect(showDesk({ conversation: null })).not.toContain("Ambil alih");
    const mine = showDesk({ conversation: conversation({ isTakenOver: true }) });
    expect(mine).toContain("Kembalikan ke Restu");
    expect(mine).not.toContain("Ambil alih");
  });
});

describe("balasan pemilik", () => {
  it("kotaknya hanya ada selama percakapannya diambil alih, dan mengutip yang belum dibalas", () => {
    expect(showDesk({ conversation: conversation({ unanswered: ["Halo?"] }) })).not.toContain("Balasanmu");
    const shown = showDesk({ conversation: conversation({ isTakenOver: true, unanswered: ["satu", "dua", "tiga", "empat"] }) });
    for (const text of ["Dimas Aryo menunggu balasanmu", "“dua”", "“empat”", "Kirim balasan"]) expect(shown).toContain(text);
    expect(shown).not.toContain("“satu”"); // Tiga yang terbaru. Selebihnya ada di percakapannya.
    expect(deskMarkup({ conversation: conversation({ isTakenOver: true }) })).toMatch(/<label for="([^"]+)"[^>]*>Balasanmu<\/label><textarea id="\1"/);
  });

  it("sesudah semuanya dibalas, pemilik tetap bisa menulis lebih dulu", () => {
    const shown = showDesk({ conversation: conversation({ isTakenOver: true }) });
    expect(shown).toContain("Kamu yang melayani Dimas Aryo");
    expect(shown).toContain("Kirim balasan");
    expect(shown).not.toContain("berjaga"); // Percakapannya sedang tidak dijaga Restu.
    expect(shown).not.toContain("Tertunda");
  });

  it("menyebut pembayaran atau kiriman yang tertunda selama ia yang melayani", () => {
    const openTask = "Mengurus kiriman KTH-1012";
    expect(showDesk({ conversation: conversation({ isTakenOver: true, openTask }) })).toContain("Tertunda: mengurus kiriman KTH-1012. Kembalikan ke Restu supaya dilanjutkan.");
    expect(showDesk({ conversation: conversation({ openTask }) })).not.toContain("Tertunda");
  });

  it("pelanggan lain yang menunggu ikut disebut, yang sedang dibuka tidak dua kali", () => {
    const awaitingReply = [{ customerId: "dimas", customerName: "Dimas Aryo" }, { customerId: "sari", customerName: "Sari Wulandari" }];
    const shown = showDesk({ awaitingReply });
    expect(shown).toContain("Sari Wulandari menunggu balasanmu Buka percakapan");
    expect(shown).not.toContain("Dimas Aryo menunggu balasanmu");
  });
});

// Tab yang ditinggal tidak boleh menghabiskan jatah gratis Vercel.
describe("kapan layar berhenti bertanya", () => {
  const stage = (change: Partial<StageView>): StageView => ({ ...calmStage, ...change });
  const pending = [{ status: "pending" }] as StageView["approvals"];
  const minutes = (count: number) => count * 60_000;

  it("menghitung lamanya tanpa kabar baru, menurut jarak antarpertanyaannya", () => {
    expect(quietFor(minutes(1), stage({ askAgainMs: 0 }), stage({ askAgainMs: 0 }))).toBe(minutes(1) + 20_000); // Jawabannya ditahan server.
    expect(quietFor(minutes(1), stage({ askAgainMs: 5_000 }), stage({ askAgainMs: 5_000 }))).toBe(minutes(1) + 5_000);
    expect(quietFor(minutes(1), stage({ askAgainMs: 0, cursor: 1 }), stage({ askAgainMs: 0, cursor: 2 }))).toBe(0);
    expect(quietFor(minutes(1), stage({ askAgainMs: 0 }), stage({ askAgainMs: null }))).toBe(0);
  });

  it("sesudah 10 menit, kecuali ada kartu: kartunya pasti habis waktu", () => {
    expect(isTooQuiet(stage({ askAgainMs: 5_000 }), minutes(10) - 1)).toBe(false);
    expect(isTooQuiet(stage({ askAgainMs: 5_000 }), minutes(10))).toBe(true);
    expect(isTooQuiet(stage({ askAgainMs: 0 }), minutes(10))).toBe(true);
    expect(isTooQuiet(stage({ askAgainMs: 5_000, approvals: pending }), minutes(30))).toBe(false);
  });
});

describe("kabar run terakhir", () => {
  const failed = run({ status: "failed", error: "jatah AI hari ini sudah habis" });
  const message = (sender: "customer" | "system") => ({ id: "m1", sender, text: "Halo", picture: null, time: "12.00" });

  it("mengaku sudah memberi tahu pelanggan hanya bila pesannya memang ada", () => {
    expect(showDesk({ activity: "stuck", stuckRun: failed, chat: [message("system")] })).toContain("jatah AI hari ini sudah habis. Pelanggan sudah diberi tahu.");
    expect(showDesk({ activity: "stuck", stuckRun: failed, chat: [message("customer")] })).not.toContain("diberi tahu");
  });

  // Pembayarannya gagal diurus, lalu pelanggannya menulis lagi dan dijawab seperti biasa.
  it("yang belum beres dikabarkan dari run yang macet, bukan dari jawaban terakhir", () => {
    const stuckRun = run({ trigger: "payment_event", status: "failed", error: "jatah AI hari ini sudah habis" });
    const shown = showDesk({ activity: "stuck", runs: [run({ summary: "Jam buka dijawab." })], stuckRun });
    expect(shown).toMatch(/Belum berhasil .*jatah AI hari ini sudah habis\. .*Coba lagi/);
    expect(shown).not.toContain("Jam buka dijawab.");
  });

  it("run yang selesai tanpa kurir tidak disebut beres", () => {
    const shown = showDesk({ activity: "stuck", stuckRun: run({ trigger: "payment_event", summary: "Pemilik mau mencoba lagi nanti." }) });
    expect(shown).toMatch(/Belum selesai .*Pesanannya sudah lunas, tetapi kurirnya belum dipesan\. Pemilik mau mencoba lagi nanti\. .*Coba lagi/);
    expect(shown).not.toContain("Dikerjakan otomatis");
  });

  it("yang macet tanpa run pun tidak mengaku sedang dikerjakan", () => {
    const shown = showDesk({ activity: "stuck" });
    expect(shown).toMatch(/Belum selesai .*Restu berhenti sebelum selesai\. .*Coba lagi/);
    expect(shown).not.toContain("Sedang dikerjakan");
  });

  // Pesan otomatis terakhirnya "Sebentar ya, Kak", dari saat kartunya dibuat. Penarikannya sendiri tidak dikabarkan.
  it("yang kartunya ditarik karena dijeda tidak disebut sudah diberi tahu, yang waktunya habis disebut", () => {
    const withCard = (status: "cancelled" | "expired", error: string) =>
      showDesk({ runs: [run({ status: "cancelled", error, events: [toolEvent({ approval: { status } as ToolEvent["approval"] })] })], chat: [message("system")] });
    expect(withCard("cancelled", "dijeda")).toContain("Restu berhenti karena dijeda.");
    expect(withCard("cancelled", "dijeda")).not.toContain("diberi tahu");
    expect(withCard("expired", "waktunya habis sebelum diputuskan")).toContain("sebelum diputuskan. Pelanggan sudah diberi tahu.");
  });

  // Pesan otomatisnya "Pembayaran sudah kami terima", dari saat kartunya dibuat. Penundaannya tidak dikabarkan.
  it("yang kartu kurirnya habis waktu tidak disebut sudah diberi tahu", () => {
    const events = [toolEvent({ approval: { status: "expired" } as ToolEvent["approval"] })];
    const stuckRun = run({ trigger: "payment_event", status: "cancelled", error: "waktunya habis sebelum diputuskan", events });
    const shown = showDesk({ activity: "stuck", stuckRun, chat: [message("system")] });
    expect(shown).toContain("Restu berhenti karena waktunya habis sebelum diputuskan.");
    expect(shown).not.toContain("diberi tahu");
  });

  describe("misi, bila itu yang paling baru", () => {
    const mission = (change: Partial<Trace>) => run({ trigger: "owner_mission", goal: "Tagih semua", ...change });
    const search = toolEvent({ sentence: "Mencari pesanan yang belum dibayar" });

    it("yang sedang dikerjakan menyebut langkahnya, walau percakapan yang dibuka tenang", () => {
      expect(showDesk({ activity: "idle", runs: [mission({ status: "running", finishedAt: null, events: [search] })] })).toMatch(/Sedang dikerjakan .*Mencari pesanan yang belum dibayar/);
      const skipped = toolEvent({ sentence: "Mengirim pesan massal", state: "failed", problem: { code: "SKIPPED", message: "", retryable: true } });
      expect(showDesk({ activity: "idle", runs: [mission({ status: "running", finishedAt: null, events: [search, skipped] })] })).toMatch(/Sedang dikerjakan .*Mencari pesanan yang belum dibayar/);
    });

    it("yang selesai menampilkan laporannya", () => {
      expect(showDesk({ runs: [mission({ summary: "Dua pengingat terkirim." }), run({ summary: "Pesanan Dimas dibuat." })] })).toMatch(/Dikerjakan otomatis .*Dua pengingat terkirim\./);
    });

    it("berkas yang dibuatnya bisa diunduh dari kabarnya, tetapi baru sesudah selesai", () => {
      const files = [{ id: "f1", runId: "r1", kind: "report", name: "rekap.csv" } as const];
      expect(showDesk({ runs: [mission({ summary: "Rekapnya sudah jadi.", files })] })).toMatch(/Rekapnya sudah jadi\. .*Unduh rekap \(CSV\)/);
      expect(showDesk({ runs: [mission({ status: "running", finishedAt: null, files })] })).not.toContain("Unduh");
    });

    it("yang gagal menyebut apa yang bisa dilakukan pemilik, bukan pelanggannya", () => {
      const shown = showDesk({ chat: [message("system")], runs: [mission({ status: "failed", error: "jatah AI hari ini sudah habis" })] });
      expect(shown).toContain("Restu berhenti karena jatah AI hari ini sudah habis. Kirim lagi perintahnya kalau masih perlu.");
      expect(shown).not.toMatch(/sudah diberi tahu|Coba lagi/);
    });

    // Run-nya selesai, tetapi rencananya tidak. "Dikerjakan otomatis" terbaca semuanya beres.
    it("yang rencananya ada yang gagal tidak disebut beres", () => {
      const plan: Trace["plan"] = [{ title: "Baca berkas stok", status: "failed" }];
      const shown = showDesk({ runs: [mission({ summary: "Berkasnya belum ada.", plan })] });
      expect(shown).toMatch(/Misimu: selesai .*Misimu selesai, tetapi ada yang belum berhasil\. .*Ada yang belum berhasil .*Berkasnya belum ada\./);
      expect(shown).not.toContain("Dikerjakan otomatis");
    });

    it.each<[Partial<Trace>, string, string]>([
      [{ status: "running", finishedAt: null }, "sedang dikerjakan", "Siap, perintahmu sedang kukerjakan."],
      [{ status: "completed" }, "selesai", "Beres, misimu sudah kuselesaikan."],
      [{ status: "failed", error: "jatah AI habis" }, "belum berhasil", "Maaf, misimu berhenti sebelum selesai."],
      [{ status: "cancelled", error: "dijeda" }, "dihentikan", "Maaf, misimu berhenti sebelum selesai."],
    ])("sosok Restu berbicara soal misinya, bukan pelanggan yang sedang dibuka: %j", (change, state, speech) => {
      const shown = showDesk({ conversation: null, runs: [mission(change)] });
      expect(shown).toMatch(new RegExp(`Misimu: ${state} ${speech.replaceAll(".", "\\.")}`));
      expect(shown).not.toMatch(/Dimas Aryo: |Begitu Dimas menulis/);
    });

    it("kartu dan pertanyaannya menyebut yang ditunggu, dan yang kamu pegang tetap disebut lebih dulu", () => {
      const waiting = mission({ status: "waiting_approval", finishedAt: null });
      const asked = { customerId: null, customerName: null, isQuestion: true, isProposal: false } as Partial<StageView["approvals"][number]>;
      expect(showDesk({ runs: [waiting] })).toContain("Misimu: menunggu restumu");
      expect(holderOf({ ...calmStage, approvals: [{ status: "pending", ...asked } as StageView["approvals"][number]] }, waiting, "Dimas Aryo")).toBe("Misimu: menunggu jawabanmu");
      expect(showDesk({ runs: [mission({})], conversation: conversation({ isTakenOver: true }) })).toContain("Dimas Aryo: kamu yang melayani");
      expect(showDesk({ runs: [mission({})], agent: paused })).toContain("Dimas Aryo: Restu dijeda");
    });

    it("yang sedang dihentikan Jeda disebut sedang berhenti", () => {
      expect(showDesk({ agent: paused, runs: [mission({ status: "running", finishedAt: null })] })).toContain("Sedang berhenti Tinggal menutup satu langkah: Tagih semua");
    });

    it("tidak menutupi percakapan yang urusannya belum beres", () => {
      const done = mission({ summary: "Dua pengingat terkirim." });
      const stuck = showDesk({ activity: "stuck", runs: [done, failed], stuckRun: failed });
      expect(stuck).toMatch(/Belum berhasil .*Coba lagi/);
      expect(stuck).not.toContain("Dua pengingat terkirim.");
      expect(showDesk({ activity: "working", runs: [done] })).toMatch(/Sedang dikerjakan .*Restu membaca pesan pelanggan\./);
    });
  });

  it("Coba lagi hanya ditawarkan bila agen tidak akan mencobanya sendiri", () => {
    expect(showDesk({ activity: "stuck", stuckRun: failed })).toContain("Coba lagi");
    for (const activity of ["idle", "working"] as const) expect(showDesk({ activity, runs: [failed] })).not.toContain("Coba lagi");
  });

  it("selama berhenti, menyebut langkah yang sedang ditutup", () => {
    expect(showDesk({ activity: "stopping", runs: [run({ status: "running", finishedAt: null })] })).toContain("Sedang berhenti Tinggal menutup satu langkah");
  });
});

it("bilah di tab lain mendahulukan restu, lalu pelanggan yang menunggu balasan", () => {
  const dimas = { customerId: "dimas", customerName: "Dimas Aryo" };
  const approval = { customerName: "Mbak Intan", isQuestion: false } as StageView["approvals"][number];
  const show = (pending: StageView["approvals"], awaitingReply: StageView["awaitingReply"], agent: StageView["agent"] = calmStage.agent) => textOf(markupOf(CallBar, { agent, pending, awaitingReply, onAnswer: () => {} }));
  expect(show([], [])).toBe("");
  expect(show([approval], [dimas])).toContain("Restu minta izin untuk Mbak Intan Putuskan");
  expect(show([approval, approval], [])).toContain("Restu menunggu 2 keputusanmu");
  expect(show([], [dimas])).toContain("Dimas Aryo menunggu balasanmu");
  expect(show([], [dimas, dimas])).toContain("2 pelanggan menunggu balasanmu");
  // Di ponsel, kabar jedanya menjadi satu dengan yang menunggu.
  expect(show([], [dimas, dimas], paused)).toContain("Restu dijeda. 2 pelanggan menunggumu. Balas");
  expect(show([], [dimas], { ...paused, blownBecause: "Refund otomatis hari ini sudah 5 kali." })).toContain("Sekring putus. Dimas Aryo menunggumu.");
  expect(show([approval], [dimas], paused)).toContain("Restu minta izin untuk Mbak Intan Putuskan");
});

it("menu bawah di ponsel menyebut berapa yang menunggu pemilik, selama masih ada", () => {
  const show = (tab: "phone" | "desk", waiting: number) => textOf(markupOf(TabBar, { tab, onTab: () => {}, waiting, events: { phone: ["m1"], desk: ["p1"], trace: [] } })).trim();
  expect(show("phone", 2)).toBe("Pelanggan Pemilik 2 menunggu kamu Jejak");
  expect(show("desk", 1)).toBe("Pelanggan Pemilik 1 menunggu kamu Jejak");
  expect(show("phone", 0)).toBe("Pelanggan Pemilik Jejak");
});

it("ponsel pelanggan menyebut siapa yang melayaninya, dan apa yang sedang terjadi", () => {
  const show = (isTakenOver: boolean, activity: StageView["activity"], isSlow = false, isPaused = false) =>
    textOf(
      markupOf(Phone, {
        storeName: "Kopi Tepi Hujan", customerName: "Dimas Aryo", chat: [{ id: "m1", sender: "customer", text: "Halo", picture: null, time: "12.00" }], isTakenOver, isPaused, activity,
        isLoading: false, isSlow, problem: null, sendRef: { current: null }, draft: "", onDraft: () => {}, onSend: () => {}, isSending: false,
        proof: "unavailable", onProof: () => {},
      }),
    );
  expect(show(false, "working")).toMatch(/Dilayani Restu, asisten AI .*Restu sedang bekerja/);
  expect(show(false, "working", true)).toContain("Model AI sedang lambat");
  expect(show(false, "stopping")).toContain("Restu sedang berhenti");
  expect(show(true, "idle")).toContain("Dilayani pemilik toko");
  expect(show(true, "idle")).not.toMatch(/Restu sedang|asisten AI/);
  expect(show(false, "idle", false, true)).toContain("Restu sedang dijeda");
  expect(show(true, "idle", false, true)).toContain("Dilayani pemilik toko");
});
