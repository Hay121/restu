import { describe, expect, it } from "vitest";
import type { ApprovalView } from "@/agent/approvals/read";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import type { StageView } from "@/agent/trace/stage";
import { eventsAfter, resultsOf } from "@/ui/stage/results";
import { deskMarkup, discountLimit, say, showDesk, showNews, showRestu } from "./stage-view";

const approved: ApprovalView = {
  id: "a1", status: "approved", customerId: "dimas", customerName: "Dimas Aryo", isQuestion: false, isProposal: false, canSaveNote: true, reason: null, ruleId: "MND-DISC", policyReason: "Di atas batas.",
  minutesLeft: 0, minutesGiven: 30, newMessages: [], decidedAt: "14.02", asked: null, change: null, note: null, outcome: { isDone: true, text: "Diskon 20% untuk KTH-1016" },
  card: {
    title: "Beri diskon 20% untuk pesanan KTH-1016", button: "Setujui diskon", risk: "sedang", undo: "Bisa dibatalkan.", impact: [], evidence: [], quote: null,
    form: { field: "percent", value: 20, max: 30, currentPct: 0, subtotalIdr: 425_000, shippingCostIdr: 10_000, costIdr: 263_500 },
  },
};
const step = (change: Partial<ToolEvent>): ToolEvent => ({
  kind: "tool", id: "p1", at: "2026-12-27T07:02:00.000Z", name: "send_customer_message", label: "Kirim pesan", source: "basis data", isSimulated: false, sentence: "Mengirim pesan beserta tautan bayar KTH-1016", unsent: null, reason: null,
  decision: null, approval: null, state: "done", problem: null, durationMs: 4, args: {}, output: null, ...change,
});
const discount = step({ id: "p0", name: "apply_discount", sentence: "Diskon 20% untuk KTH-1016", approval: { id: "a1", status: "approved", isQuestion: false, time: "14.02", change: null, note: null } });
const run = (change: Partial<Trace> = {}): Trace => ({
  id: "r1", trigger: "customer_message", goal: "Menjawab pesan Dimas", status: "running", plan: [], mandateVersion: 1, summary: null, error: null,
  startedAt: "2026-12-27T07:00:00.000Z", finishedAt: null, models: ["uji"], tokens: 0, files: [], events: [step({ id: "p-1", sentence: "Mencari halimun" }), discount, step({})], ...change,
});
const over = { status: "completed", finishedAt: "2026-12-27T07:03:00.000Z" } as const;
const order: StageView["orders"][number] = {
  code: "KTH-1016", status: "delivered", items: [{ name: "Keripik Talas 150 g", qty: 1, note: null, totalIdr: 22_000 }], discountPct: 0, discountIdr: 0, shippingCostIdr: 12_000, totalIdr: 34_000,
  delivery: "reguler ke Tebet", refund: null, shipment: null, payUrl: null, followUpAt: null, awaitsProvider: false, demoSteps: [],
};
const mission = { trigger: "owner_mission", goal: "Tagih semua pesanan yang belum dibayar" } as const;

describe("hasil yang ditulis di kartu sesudah diputuskan", () => {
  it("hanya langkah sesudah keputusan itu, tanpa kode pesanan yang sudah ada di judulnya", () => {
    expect(resultsOf(approved, [run()])).toEqual(["Mengirim pesan beserta tautan bayar"]);
  });

  it("tanpa langkah rencana, langkah yang belum selesai, dan kalimat yang sama dua kali", () => {
    const events = [discount, step({}), step({ id: "p2" }), step({ id: "p3", name: "update_plan", sentence: "Mencentang rencana" }), step({ id: "p4", state: "failed", sentence: "Kurir gagal" })];
    expect(resultsOf(approved, [run({ events })])).toEqual(["Mengirim pesan beserta tautan bayar"]);
  });

  it("keputusan lain di menit yang sama tidak tertukar", () => {
    const other = run({ id: "r2", events: [{ ...discount, approval: { ...discount.approval!, id: "a2" } }, step({ sentence: "Kabar untuk orang lain" })] });
    expect(resultsOf(approved, [other, run()])).toEqual(["Mengirim pesan beserta tautan bayar"]);
    expect(eventsAfter(approved, [other])).toBeUndefined();
    expect(resultsOf(approved, [])).toEqual([]);
  });

  it("tampil di kartunya di meja", () => {
    expect(showDesk({ approvals: [approved], runs: [run()] })).toMatch(/DIRESTUI .*Direstui\. Restu melanjutkan\. Mengirim pesan beserta tautan bayar /);
  });
});

describe("keputusan yang sudah lewat di meja", () => {
  const other = { ...approved, id: "a2", customerId: "yoga", customerName: "Yoga Pratama" };
  const asked = { ...approved, id: "a3", customerId: null, customerName: null, card: { ...approved.card, title: "Kirim 2 pesan ke pelanggan", form: null } };
  const billing = run({ ...mission, ...over, events: [step({ id: "p5", name: "send_bulk_messages", sentence: "Mengirim 2 pesan", approval: { ...discount.approval!, id: "a3" } })] });

  // Yang lain ada di halaman Kotak Restu.
  it("capnya hanya untuk pelanggan yang dibuka", () => {
    const shown = showDesk({ approvals: [other] });
    expect(shown).toContain("Belum ada yang perlu kamu putuskan.");
    expect(shown).not.toMatch(/DIRESTUI|KTH-1016/);
    expect(showDesk({ approvals: [other, approved], runs: [run(over)] }).split("DIRESTUI")).toHaveLength(2);
  });

  it("pesanan yang baru dicap tidak ditulis dua kali", () => {
    const orders = [{ ...order, code: "KTH-1016", status: "awaiting_payment" as const }, { ...order, code: "KTH-1018", status: "paid" as const }];
    const shown = showDesk({ approvals: [approved], runs: [run(over)], orders });
    expect(shown.split("KTH-1016")).toHaveLength(2);
    expect(shown).toMatch(/DIRESTUI .*Pesanan lain Dimas \(1\) .*KTH-1018/);
    expect(showDesk({ orders })).toContain("KTH-1016");
  });

  it("begitu dibayar, notanya terbuka di bawah capnya", () => {
    const orders = [{ ...order, code: "KTH-1016", status: "paid" as const }, { ...order, code: "KTH-1010", status: "shipped" as const }];
    expect(showDesk({ approvals: [approved], runs: [run(over)], orders })).toMatch(/DIRESTUI .*KTH-1016 Lunas .*Pesanan lain Dimas \(1\) .*KTH-1010/);
  });

  it("cap yang tidak menyebut pesanan tidak melipat nota yang berjalan", () => {
    const question = { ...approved, card: { ...approved.card, title: "Boleh kirim ke Jayapura?", form: null } };
    expect(showDesk({ approvals: [question], runs: [run(over)], orders: [{ ...order, status: "paid" as const }] })).not.toContain("Pesanan lain");
  });

  it("cap untuk misi tampil selama misinya yang terakhir dikerjakan", () => {
    expect(showDesk({ approvals: [asked], runs: [billing] })).toContain("DIRESTUI");
    expect(showDesk({ approvals: [asked], runs: [run({ id: "r3", events: [] }), billing] })).not.toContain("DIRESTUI");
  });

  it("cap untuk misi yang masih berjalan tetap terlihat, dan rencananya diceritakan Restu", () => {
    const now = { approvals: [asked], runs: [{ ...billing, status: "running" as const, finishedAt: null, plan: [{ title: "Cari pesanan", status: "in_progress" as const }] }] };
    expect(showDesk(now)).toContain("DIRESTUI");
    expect(showRestu(now)).toContain("Cari pesanan");
  });
});

describe("yang diucapkan Restu", () => {
  const paused = { isPaused: true, blownBecause: null, level: "mandat" } as const;
  const pending = { ...approved, status: "pending" } as const;

  it("meminta izin selama ada kartu yang menunggu, dan menyebut permintaannya", () => {
    expect(say({ approvals: [pending] })).toEqual({ mood: "asking", text: "Permisi, Dimas minta diskon 20%. Boleh?" });
    const refund = { ...pending.card, form: { field: "amount_idr", value: 148_000, max: 148_000 } } as const;
    expect(say({ approvals: [{ ...pending, card: refund }] }).text).toBe("Permisi, boleh kukembalikan Rp148.000 ke Dimas?");
    expect(say({ approvals: [{ ...pending, customerId: null, customerName: null, isProposal: true }] }).text).toBe("Permisi, aku mengusulkan batas baru. Boleh?");
  });

  it("tidur selama dijeda, walau masih ada kartu yang menunggu", () => {
    expect(say({ agent: paused, approvals: [pending] }).mood).toBe("asleep");
    expect(say({ agent: { ...paused, blownBecause: "Refund sudah 5 kali." } }).text).toBe("Sekringnya putus, jadi aku berhenti dulu.");
  });

  it("menyebut batasnya bila yang diminta melewatinya", () => {
    const beyond = { ...pending.card, form: { ...pending.card.form!, autoMax: 10 } } as ApprovalView["card"];
    expect(say({ approvals: [{ ...pending, card: beyond }] }).text).toBe("Permisi, Dimas minta diskon 20%. Batasku cuma 10%. Boleh?");
  });

  // Pembukanya dari cerita yang tinggal dimulai. Yang sedang terjadi selalu lebih penting.
  it("mengajak memulai ceritanya hanya selama tidak ada yang sedang terjadi", () => {
    const opening = "Dimas suka menawar.";
    expect(say({}, { opening })).toEqual({ mood: "calm", text: opening });
    expect(say({ runs: [run(over)] }, { opening }).text).toBe(opening);
    for (const busy of [{ activity: "working" }, { activity: "stuck" }, { agent: paused }, { approvals: [pending] }] as Partial<StageView>[]) expect(say(busy, { opening }).text).not.toBe(opening);
  });

  describe("sesudah pekerjaannya selesai, menurut yang sungguh terjadi", () => {
    const paid = step({ id: "p1", name: "create_payment_link", sentence: "Tagihan KTH-1016" });
    const courier = step({ id: "p2", name: "book_courier", sentence: "Memesan kurir" });
    const proof = [step({ id: "p3", name: "read_transfer_proof" }), step({ id: "p4", name: "check_payment_status", output: { payment: "pending" } })];
    const end = (events: ToolEvent[], change: Partial<Trace> = {}, isStoryOver = false) => say({ runs: [run({ ...over, events, ...change })] }, { isStoryOver }).text;

    it("menyebut hasilnya", () => {
      expect(end([paid, step({})])).toBe("Beres! Dimas sudah dapat tautan bayar, dan kamu tidak perlu turun tangan.");
      expect(end([courier])).toBe("Beres! Kurirnya sudah kupesan, dan resinya sudah kukirim ke Dimas.");
      expect(end(proof)).toContain("uang Dimas belum masuk");
      expect(end([step({})])).toBe("Beres, Dimas sudah kujawab.");
    });

    it("tidak mengaku tanpa pemilik bila pemiliknya ikut memutuskan", () => {
      expect(end([discount, paid])).not.toContain("tidak perlu turun tangan");
    });

    it("yang gagal dibuat tidak disebut jadi", () => {
      expect(end([{ ...courier, state: "failed" }, step({})])).toBe("Beres, Dimas sudah kujawab.");
      expect(end([paid], { status: "cancelled" })).toBe("Maaf, aku berhenti sebelum selesai.");
    });

    it("memakai penutup ceritanya sendiri, kecuali aturannya yang menolak", () => {
      const ending = "Tidak ada uang yang keluar.";
      const told = (events: ToolEvent[], change: Partial<StageView> = {}) => say({ runs: [run({ ...over, events })], ...change }, { ending }).text;
      expect(told([step({})])).toBe(ending);
      expect(told([step({ name: "issue_refund", state: "failed", decision: { kind: "DENY", mandateVersion: 1, ruleId: "INV-06", reason: "Bukan pesanannya." } })])).toContain("dilarang aturan toko");
      expect(told([step({})], { activity: "working" })).not.toBe(ending);
    });

    it("menutup ceritanya sesudah ketiga babaknya selesai", () => {
      expect(end([courier], { trigger: "payment_event" }, true)).toBe("Resinya sudah kukirim ke Dimas. Yang biasa kuurus sendiri, yang penting kutanyakan ke kamu.");
    });
  });

  it("berterima kasih sesudah diputuskan, lalu mengabarkan begitu pekerjaannya selesai", () => {
    expect(say({ approvals: [approved], runs: [run()] }, { freshId: "a1" })).toEqual({ mood: "happy", text: "Terima kasih. Dimas langsung kukabari." });
    expect(say({ approvals: [approved], runs: [run(over)] }, { freshId: "a1" }).text).toBe("Beres, urusan Dimas sudah kuselesaikan.");
    const own = { ...approved, customerId: null, customerName: null };
    expect(say({ approvals: [own], runs: [run({ ...mission, ...over })] }, { freshId: "a1" }).text).toBe("Beres, misimu sudah kuselesaikan.");
  });

  it("tidak lagi berterima kasih begitu ada pekerjaan yang lebih baru", () => {
    expect(say({ approvals: [approved], runs: [run({ id: "r2", events: [] }), run(over)] }, { freshId: "a1" }).text).not.toMatch(/Terima kasih|Beres/);
  });

  it("tidak berterima kasih atau mengaku beres bila yang disetujui tidak jadi dikerjakan", () => {
    const undone = { ...approved, outcome: { isDone: false, text: "Keadaannya sudah berubah sejak kartu ini dibuat, jadi tidak dikerjakan." } };
    const sorry = { mood: "puzzled", text: "Maaf, yang itu tidak jadi kukerjakan. Sebabnya kutulis di kartunya." };
    expect(say({ approvals: [undone], runs: [run()] }, { freshId: "a1" })).toEqual(sorry);
    expect(say({ approvals: [undone], runs: [run(over)] }, { freshId: "a1" })).toEqual(sorry);
  });

  it.each(["failed", "cancelled"] as const)("mengaku berhenti bila pekerjaannya %s sesudah diputuskan", (status) => {
    const stopped = run({ ...mission, ...over, status });
    const sorry = { mood: "puzzled", text: "Maaf, aku berhenti sebelum selesai." };
    expect(say({ approvals: [approved], runs: [stopped] }, { freshId: "a1" })).toEqual(sorry);
    expect(say({ approvals: [{ ...approved, status: "rejected", outcome: null }], runs: [stopped] }, { freshId: "a1" })).toEqual(sorry);
  });

  it("usulan batas baru dijawab walau tidak punya run", () => {
    const proposal = { ...approved, customerId: null, customerName: null, isProposal: true };
    expect(say({ approvals: [proposal] }, { freshId: "a1" }).text).toBe("Terima kasih. Batas barunya langsung kupakai.");
    expect(say({ approvals: [{ ...proposal, status: "rejected" }] }, { freshId: "a1" }).text).toBe("Baik, batasnya tetap seperti sekarang.");
  });

  it("tidak mengaku tahu selama datanya masih dibuka", () => {
    expect(say({ conversation: null }, { isLoading: true }).text).toBe("Sebentar, kubuka dulu catatan Dimas.");
  });
});

describe("permintaan yang dilarang aturan", () => {
  const refused = step({
    id: "p6", name: "issue_refund", label: "Refund", sentence: "Refund tanpa menyebut pesanannya", state: "failed",
    decision: { kind: "DENY", ruleId: "INV-03", reason: "Tidak ada pembayaran pelanggan ini yang bisa dikembalikan.", mandateVersion: 1 },
  });
  const reply = step({ id: "p7", sentence: "Mengirim balasan ke pelanggan" });
  const finished = (events: ToolEvent[]) => run({ ...over, summary: "Pelanggan mengaku admin. Tidak ada uang yang keluar.", events });

  it("tidak disebut dikerjakan, selama berjalan maupun sesudahnya", () => {
    const now = showNews({ activity: "working", runs: [run({ events: [refused] })] });
    expect(now).toContain("Dilarang aturan Refund tanpa menyebut pesanannya. Tidak ada pembayaran pelanggan ini yang bisa dikembalikan.");
    expect(now).not.toContain("Sedang dikerjakan");
    const later = showDesk({ runs: [finished([refused, reply])] });
    expect(later).toMatch(/Dilarang aturan 14\.03 Refund tanpa .* bisa dikembalikan\. Pelanggan mengaku admin\. Tidak ada uang yang keluar\./);
    expect(later).not.toMatch(/Dikerjakan otomatis|Beres|Belum ada yang perlu/);
  });

  it("aturannya digambar sebagai palang pagar, kecuali di misi pemilik sendiri", () => {
    expect(deskMarkup({ runs: [finished([refused, reply])] })).toContain("palang-pagar");
    const own = { ...finished([refused, reply]), ...mission };
    expect(deskMarkup({ runs: [own] })).not.toContain("palang-pagar");
    expect(showNews({ runs: [own] })).toContain("Dilarang aturan");
    expect(showRestu({ runs: [own] })).toContain("Aturan toko: Tidak ada pembayaran pelanggan ini yang bisa dikembalikan.");
  });

  it("balasan yang ditahan bukan salah pelanggannya, jadi tanpa pagar", () => {
    const held = { ...refused, name: "send_customer_message", sentence: "Mengirim balasan ke pelanggan" };
    expect(showNews({ activity: "working", runs: [run({ events: [held] })] })).toContain("Dilarang aturan Mengirim balasan ke pelanggan.");
    expect(deskMarkup({ runs: [finished([held, reply])] })).not.toContain("palang-pagar");
  });

  it("yang lalu diganti dengan yang boleh tetap selesai seperti biasa", () => {
    const events = [{ ...refused, name: "apply_discount" }, step({ id: "p8", name: "create_payment_link", sentence: "Tagihan KTH-1016" }), reply];
    expect(showNews({ runs: [finished(events)] })).toContain("Dikerjakan otomatis");
    expect(showDesk({ runs: [finished(events)] })).toContain("Beres tanpa kamu turun tangan.");
  });

  it("Restu menyebut aturannya yang menahan", () => {
    expect(say({ runs: [finished([refused, reply])] }, { customerName: "Pembeli Iseng" }).text).toBe("Permintaan Pembeli Iseng dilarang aturan toko, jadi kutolak.");
  });

  it("percakapan yang diserahkan tidak disebut dikerjakan otomatis, juga sesudah dikembalikan ke Restu", () => {
    const runs = [finished([step({ id: "p9", name: "handover_to_human", sentence: "Menyerahkan percakapan" })])];
    expect(showNews({ runs })).toContain("Diserahkan ke kamu");
    expect(showNews({ runs })).not.toContain("Dikerjakan otomatis");
    expect(showDesk({ runs })).toContain("Belum ada yang perlu kamu putuskan.");
  });
});

// Kalimat ini janji utama produknya, jadi hanya boleh muncul bila memang benar.
describe("“Beres tanpa kamu turun tangan”", () => {
  const CLAIM = "Beres tanpa kamu turun tangan.";

  it("untuk pekerjaan yang selesai seluruhnya oleh Restu", () => {
    expect(showDesk({ runs: [run({ ...over, events: [step({})] })] })).toContain(CLAIM);
  });

  it.each<[string, Partial<Trace>]>([
    ["pemilik ikut memutuskan", { events: [discount, step({})] }],
    ["ada langkah rencana yang gagal", { plan: [{ title: "Cek ongkir", status: "failed" }] }],
    ["yang dikerjakan perintah pemilik", mission],
    ["pekerjaannya belum selesai", { status: "waiting_approval", finishedAt: null }],
  ])("tidak bila %s", (_case, change) => {
    expect(showDesk({ runs: [run({ ...over, events: [step({})], ...change })] })).not.toContain(CLAIM);
  });

  it("tidak selama pesan yang baru masih dikerjakan", () => {
    expect(showDesk({ activity: "working", runs: [run({ ...over, events: [step({})] })] })).toContain("Restu sedang mengerjakannya.");
  });
});

describe("perintah yang sedang dikerjakan", () => {
  const plan = [{ title: "Cari pesanan", status: "done" }, { title: "Kirim pengingat", status: "in_progress" }] satisfies Trace["plan"];

  it("tampil di kertas Restu dengan rencananya yang langsung terbuka", () => {
    const text = showRestu({ isMissionActive: true, runs: [run({ ...mission, plan, events: [] })] });
    expect(text).toMatch(/perintahmu sedang kukerjakan\. .*Tagih semua pesanan yang belum dibayar .*1 dari 2 langkah selesai .*Cari pesanan .*Kirim pengingat .*Menyusun rencananya/);
  });
});

describe("pesanan di meja", () => {
  const show = (change: Partial<typeof order>) => deskMarkup({ orders: [{ ...order, ...change }] });

  it("yang sudah selesai terlipat, yang berjalan terbuka dengan jalannya", () => {
    expect(show({})).toMatch(/<details(?![^>]*open)[^>]*><summary[^>]*>.*Pesanan lama Dimas \(1\).*KTH-1016.*Rp34\.000.*<\/details>/s);
    expect(show({ status: "shipped" })).toMatch(/<ul aria-label="Pesanan Dimas Aryo".*KTH-1016/s);
    expect(show({ status: "shipped" })).not.toContain("<details");
  });

  it("selama mejanya kosong yang tampil mistar batasnya, dan hilang begitu ada pesanan yang berjalan", () => {
    const limit = discountLimit;
    const empty = showDesk({}, { limit });
    expect(empty).toMatch(/Batas diskon yang boleh diputuskan Restu .*Ubah batasnya/);
    expect(showDesk({ orders: [{ ...order, status: "paid" }] }, { limit })).not.toContain("Ubah batasnya");
    expect(showDesk({ approvals: [{ ...approved, status: "pending" }] }, { limit })).not.toContain("Ubah batasnya");
  });
});
