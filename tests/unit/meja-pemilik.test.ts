import { describe, expect, it } from "vitest";
import type { ApprovalView } from "@/agent/approvals/read";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import type { StageView } from "@/agent/trace/stage";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { MissionBox } from "@/ui/mission-box";
import { eventsAfter, resultsOf } from "@/ui/stage/results";
import { newsworthy, speechOf } from "@/ui/stage/speech";
import { calmStage, deskMarkup, markupOf, showDesk, textOf } from "./stage-view";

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

  it("capnya hanya untuk pelanggan yang dibuka, milik pelanggan lain tersimpan di bawah", () => {
    const shown = showDesk({ approvals: [other] });
    expect(shown).not.toContain("DIRESTUI");
    expect(shown).toMatch(/Belum ada yang perlu kamu putuskan\..*Diputuskan sebelumnya .*Direstui: Beri diskon 20%/);
    expect(showDesk({ approvals: [other, approved], runs: [run(over)] })).toMatch(/DIRESTUI .*Diputuskan sebelumnya/);
  });

  it("cap untuk misi tampil selama misinya yang terakhir dikerjakan", () => {
    expect(showDesk({ approvals: [asked], runs: [billing] })).toContain("DIRESTUI");
    expect(showDesk({ approvals: [asked], runs: [run({ id: "r3", events: [] }), billing] })).not.toContain("DIRESTUI");
  });

  // Di layar yang pendek hanya yang teratas terlihat: kartu yang ditunggu misinya jatuh capnya di tempat yang sama, sedangkan
  // keputusan lama mengalah kepada perintah yang sedang berjalan.
  it("cap untuk misi yang masih berjalan tetap di atas surat perintahnya, cap lain di bawahnya", () => {
    const plan = [{ title: "Cari pesanan", status: "in_progress" }] satisfies Trace["plan"];
    expect(showDesk({ approvals: [asked], runs: [{ ...billing, status: "running", finishedAt: null, plan }] })).toMatch(/DIRESTUI .*Cari pesanan/);
    expect(showDesk({ approvals: [approved], runs: [run({ ...mission, id: "r3", plan, events: [] }), run(over)] })).toMatch(/Cari pesanan .*DIRESTUI/);
  });
});

describe("yang diucapkan Restu di meja", () => {
  const say = (change: Partial<StageView>, { freshId = null, isLoading = false, isGuideDone = false }: { freshId?: string | null; isLoading?: boolean; isGuideDone?: boolean } = {}) => {
    const stage = { ...calmStage, ...change };
    return speechOf({ stage, news: newsworthy(stage), customerName: "Dimas Aryo", isLoading, freshId, isGuideDone });
  };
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

  // Langkah terakhir Panduan memang Jeda. Penutupnya tidak boleh terasa seperti toko tutup.
  it("bangun dan senang bila dijeda sebagai langkah terakhir Panduan, kecuali sekringnya putus", () => {
    expect(say({ agent: paused }, { isGuideDone: true })).toEqual({ mood: "happy", text: "Semua langkahnya sudah kamu coba. Nyalakan aku lagi, ya." });
    expect(say({ agent: { ...paused, blownBecause: "Refund sudah 5 kali." } }, { isGuideDone: true }).mood).toBe("asleep");
    expect(say({}, { isGuideDone: true }).text).not.toContain("Nyalakan");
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
    const now = showDesk({ activity: "working", runs: [run({ events: [refused] })] });
    expect(now).toContain("Dilarang aturan Refund tanpa menyebut pesanannya. Tidak ada pembayaran pelanggan ini yang bisa dikembalikan.");
    expect(now).not.toContain("Sedang dikerjakan");
    const later = showDesk({ runs: [finished([refused, reply])] });
    expect(later).toMatch(/Dilarang aturan 14\.03 Refund tanpa .* bisa dikembalikan\. Pelanggan mengaku admin\. Tidak ada uang yang keluar\./);
    expect(later).not.toContain("Dikerjakan otomatis");
  });

  it("aturannya digambar sebagai palang pagar, kecuali di misi pemilik sendiri", () => {
    expect(deskMarkup({ runs: [finished([refused, reply])] })).toContain("palang-pagar");
    const own = { ...finished([refused, reply]), ...mission };
    expect(deskMarkup({ runs: [own] })).not.toContain("palang-pagar");
    expect(showDesk({ runs: [own] })).toContain("Dilarang aturan");
  });

  it("balasan yang ditahan bukan salah pelanggannya, jadi tanpa pagar", () => {
    const held = { ...refused, name: "send_customer_message", sentence: "Mengirim balasan ke pelanggan" };
    const stage = { activity: "working" as const, runs: [run({ events: [held] })] };
    expect(showDesk(stage)).toContain("Dilarang aturan Mengirim balasan ke pelanggan.");
    expect(deskMarkup(stage)).not.toContain("palang-pagar");
  });

  it("yang lalu diganti dengan yang boleh tetap selesai seperti biasa", () => {
    const events = [{ ...refused, name: "apply_discount" }, step({ id: "p8", name: "create_payment_link", sentence: "Tagihan KTH-1016" }), reply];
    expect(showDesk({ runs: [finished(events)] })).toContain("Dikerjakan otomatis");
  });

  it("Restu menyebut aturannya yang menahan", () => {
    const stage = { ...calmStage, runs: [finished([refused, reply])] };
    expect(speechOf({ stage, news: newsworthy(stage), customerName: "Pembeli Iseng", isLoading: false, freshId: null }).text).toBe("Permintaan Pembeli Iseng dilarang aturan toko, jadi kutolak.");
  });

  it("percakapan yang diserahkan tidak disebut dikerjakan otomatis", () => {
    const shown = showDesk({ runs: [finished([step({ id: "p9", name: "handover_to_human", sentence: "Menyerahkan percakapan" })])] });
    expect(shown).toContain("Diserahkan ke kamu");
    expect(shown).not.toContain("Dikerjakan otomatis");
  });
});

describe("misi yang sedang berjalan di meja", () => {
  const plan = [{ title: "Cari pesanan", status: "done" }, { title: "Kirim pengingat", status: "in_progress" }] satisfies Trace["plan"];

  it("tampil sebagai surat perintah dengan rencananya, dan hilang begitu selesai", () => {
    const text = showDesk({ isMissionActive: true, runs: [run({ ...mission, plan, events: [] })] });
    expect(text).toMatch(/Tagih semua pesanan yang belum dibayar .*Cari pesanan .*Kirim pengingat .*Sedang dikerjakan Restu menyusun rencananya\./);
    expect(showDesk({ runs: [run({ ...mission, ...over, plan, summary: "Dua pengingat terkirim." })] })).not.toContain("Kirim pengingat");
  });

  it("perintah yang sudah diketik tidak hilang selama misi lain berjalan", () => {
    const box = (text: string) => markupOf(MissionBox, { templates: MISSION_TEMPLATES, isBusy: true, isSlim: true, text, onText: () => {}, onSend: async () => null });
    const inputOf = (html: string) => html.match(/<textarea[^>]*class="([^"]*)"/)![1]!.split(" ");
    expect(inputOf(box(""))).toContain("hidden");
    expect(inputOf(box("Rekap minggu ini"))).not.toContain("hidden");
    expect(textOf(box("Rekap minggu ini"))).toContain("Restu mengerjakan satu misi tiap kali.");
  });
});

describe("pesanan di meja", () => {
  const order: StageView["orders"][number] = {
    code: "KTH-1016", status: "delivered", items: [{ name: "Keripik Talas 150 g", qty: 1, note: null, totalIdr: 22_000 }], discountPct: 0, discountIdr: 0, shippingCostIdr: 12_000, totalIdr: 34_000,
    delivery: "reguler ke Tebet", refund: null, shipment: null, payUrl: null, followUpAt: null, awaitsProvider: false, demoSteps: [],
  };
  const show = (change: Partial<typeof order>) => deskMarkup({ orders: [{ ...order, ...change }] }).split("Pesanan Dimas Aryo")[1]!;

  it("yang sudah selesai terlipat, yang berjalan terbuka dengan jalannya", () => {
    expect(show({})).toMatch(/<details(?![^>]*open)[^>]*>.*KTH-1016.*Rp34\.000.*<\/details>/);
    expect(show({ status: "shipped" })).not.toContain("<details");
  });

  it("yang masih punya langkah demo tidak dilipat, supaya tombolnya terlihat", () => {
    const html = show({ demoSteps: ["follow_up"] });
    expect(html).not.toContain("<details");
    expect(textOf(html)).toContain("Alat demo: tekan untuk memainkan kejadiannya. Waktu tindak lanjut tiba");
  });
});
