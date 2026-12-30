import { describe, expect, it } from "vitest";
import type { StageView } from "@/agent/trace/stage";
import { GUIDE, listGuide } from "@/domain/demo/scenarios";
import { actLabel, actsOf, currentActOf, draftOf, EMPTY, endingOf, extrasOf, firstDraftOf, nextMoveOf, noteOf, openingOf, readyStoryOf, shortLabel, type Draft } from "@/ui/stage/story";
import { busiestTab } from "@/ui/stage/use-story-tab";
import { calmStage } from "./stage-view";

const step = (number: number) => GUIDE.find((one) => one.number === number)!;
const SARI = "Sari Wulandari", DIMAS = "Dimas Aryo";
const order = { code: "KTH-1016", status: "awaiting_payment", items: [], discountPct: 0, discountIdr: 0, shippingCostIdr: 12_000, totalIdr: 204_000, delivery: null, refund: null, shipment: null, payUrl: "https://toko.test/bayar/a", followUpAt: null, awaitsProvider: false, demoSteps: ["pay"] } satisfies StageView["orders"][number];
const card = { status: "pending" } as StageView["approvals"][number];

type Change = { draft?: Draft; isLoading?: boolean; playing?: number };
const moveOf = (customerName: string, stage: Partial<StageView> = {}, { draft = EMPTY, isLoading = false, playing }: Change = {}) =>
  nextMoveOf({ stage: { ...calmStage, ...stage }, guide: GUIDE, customerName, isLoading, draft, playing: playing === undefined ? null : step(playing) });

describe("babak dan percobaan di Panggung", () => {
  it("ceritanya tiga babak, dan setiap langkah Panduan lain tetap bisa dicoba", () => {
    expect(actsOf(GUIDE).map(actLabel)).toEqual(["Sari pesan kopi", "Dimas minta diskon", "Sari membayar"]);
    expect([...actsOf(GUIDE), ...extrasOf(GUIDE)].map(({ number }) => number).sort()).toEqual(GUIDE.map(({ number }) => number));
  });

  it("percobaan yang fiturnya dimatikan ikut hilang", () => {
    expect(extrasOf(listGuide({ mayAttachProof: false })).map(({ number }) => number)).toEqual([6, 4, 8, 5, 9]);
  });

  // Balonnya paling banyak tiga baris, baris di daftarnya dua, dan karcisnya di ponsel dua baris.
  it("tiap cerita punya pembuka dan keterangan yang pendek", () => {
    for (const story of GUIDE) expect(openingOf(story)?.length, story.title).toBeLessThanOrEqual(84);
    for (const story of extrasOf(GUIDE)) expect(noteOf(story).length, story.title).toBeLessThanOrEqual(74);
    for (const act of actsOf(GUIDE)) expect(shortLabel(act).length, act.title).toBeLessThanOrEqual(12);
  });

  // Batas diskonnya bisa diubah pengunjung.
  it("tidak menyebut angka yang bisa berubah", () => {
    for (const story of GUIDE) expect(`${openingOf(story)} ${noteOf(story)}`, story.title).not.toMatch(/\d+%|Rp\d/);
  });
});

describe("isi awal kotak tulis", () => {
  it("cerita pertama orang itu, lengkap dengan lampirannya", () => {
    expect(firstDraftOf(GUIDE, SARI, [])).toEqual({ text: step(1).text, hasProof: false, story: step(1) });
    expect(firstDraftOf(GUIDE, "Fajar Nugroho", [1, 2])).toMatchObject({ hasProof: true, story: { number: 7 } });
  });

  // Sari dan Yoga masing-masing punya dua cerita. Yang kedua hanya terisi bila dipilih.
  it("kosong bila ceritanya sudah dicoba, atau orangnya tidak punya cerita", () => {
    expect(firstDraftOf(GUIDE, SARI, [1])).toEqual(EMPTY);
    expect(firstDraftOf(GUIDE, "Bu Ratna", [])).toEqual(EMPTY);
  });
});

describe("tombol langkah berikutnya", () => {
  it("mengirim teksnya selama kotaknya berisi, juga saat ada kartu yang menunggu", () => {
    expect(moveOf(SARI, {}, { draft: draftOf(step(1)) })).toEqual({ kind: "send" });
    expect(moveOf(SARI, { approvals: [card] }, { draft: { ...EMPTY, text: "Halo kak" } })).toEqual({ kind: "send" });
    expect(moveOf(SARI, {}, { draft: { ...EMPTY, text: "  " } }).kind).not.toBe("send");
  });

  it("mengantar ke babak yang belum dicoba, lalu ke percobaan lain", () => {
    expect(moveOf(SARI)).toMatchObject({ kind: "go", story: { number: 1 } });
    expect(moveOf(SARI, { guideDone: [1] })).toMatchObject({ kind: "go", story: { number: 2 } });
    expect(moveOf(DIMAS, { guideDone: [1, 2] })).toMatchObject({ kind: "go", story: { number: 3 }, isRepeat: false });
    expect(moveOf(SARI, { guideDone: [1, 2, 3] })).toEqual({ kind: "more" });
    expect(moveOf(DIMAS, { guideDone: [1, 2, 3, 6] })).toEqual({ kind: "more" });
  });

  it("mengulang babak yang pesannya terkirim tetapi tidak selesai", () => {
    const chat = [{ id: "m1", sender: "customer" as const, text: step(2).text!, picture: null, time: "09.00" }];
    expect(moveOf(DIMAS, { guideDone: [1], chat })).toMatchObject({ kind: "go", story: { number: 2 }, isRepeat: true });
  });

  it("membayar hanya di babak membayar, dan hanya bila Sari punya tagihan", () => {
    expect(moveOf(SARI, { guideDone: [1], orders: [order] }), "Dimas lebih dulu").toMatchObject({ kind: "go", story: { number: 2 } });
    expect(moveOf(SARI, { guideDone: [1, 2], orders: [order] })).toEqual({ kind: "pay", orderCode: "KTH-1016", totalIdr: 204_000 });
    expect(moveOf(SARI, { guideDone: [1, 2], orders: [{ ...order, demoSteps: [] }] })).toMatchObject({ kind: "wait", text: expect.stringContaining("Bayar di sini") });
    expect(moveOf(SARI, { guideDone: [1, 2], orders: [{ ...order, status: "cancelled", demoSteps: [], payUrl: null }] })).toMatchObject({ kind: "go", story: { number: 1 }, isRepeat: true });
  });

  it.each<[string, Partial<StageView>, RegExp, boolean]>([
    ["kartunya menunggu", { activity: "waiting", approvals: [card] }, /Giliranmu sebagai pemilik/, false],
    ["Restu bekerja", { activity: "working" }, /sedang bekerja/, true],
    ["Restu sedang berhenti", { activity: "stopping" }, /sedang berhenti/, true],
    ["misinya berjalan", { isMissionActive: true }, /perintahmu/, true],
    ["Restu macet", { activity: "stuck" }, /di tengah jalan/, false],
    ["Restu dijeda", { agent: { ...calmStage.agent, isPaused: true } }, /Tekan Nyalakan lagi/, false],
    ["pemilik yang melayani", { conversation: { id: "c1", isBlocked: false, isTakenOver: true, unanswered: ["Halo?"], openTask: null } }, /Sari menunggu balasanmu/, false],
  ])("bukan giliran ponselnya selama %s", (_case, stage, text, isBusy) => {
    expect(moveOf(SARI, { guideDone: [1], ...stage })).toEqual({ kind: "wait", text: expect.stringMatching(text), isBusy });
  });

  it("selama percakapannya dibuka tidak menawarkan apa pun", () => {
    expect(moveOf(SARI, {}, { isLoading: true })).toMatchObject({ kind: "wait", isBusy: true });
  });

  it("di percobaan Jeda mengingatkan tombolnya, sampai ditekan", () => {
    const working = { activity: "working" as const };
    expect(moveOf("Yoga Pratama", working, { playing: 9 })).toMatchObject({ text: "Sekarang tekan Jeda di atas." });
    expect(moveOf("Yoga Pratama", working, { playing: 4 })).toMatchObject({ text: "Restu sedang bekerja…" });
    expect(moveOf("Yoga Pratama", { ...working, agent: { ...calmStage.agent, isPaused: true } }, { playing: 9 })).not.toMatchObject({ text: expect.stringContaining("Jeda") });
  });
});

describe("tab yang dibuka di ponsel", () => {
  const runOf = (change: Partial<StageView["runs"][number]>) => ({ status: "completed", trigger: "customer_message", ...change }) as StageView["runs"][number];
  const waiting = { ...calmStage.conversation!, unanswered: ["Halo"] };
  const paused = { ...calmStage.agent, isPaused: true };

  it.each<[string, Partial<StageView>, string]>([
    ["Restu selama ia bekerja", { activity: "working", runs: [runOf({ status: "running" })] }, "restu"],
    ["pelanggan sesudah ia dijawab", { runs: [runOf({})] }, "phone"],
    ["Restu untuk laporan perintah pemilik", { runs: [runOf({ trigger: "owner_mission" })] }, "restu"],
    ["pemilik selama kartunya menunggu", { activity: "waiting", approvals: [{ ...card, customerId: "dimas" }], runs: [runOf({ status: "waiting_approval" })] }, "desk"],
    ["Restu sesudah Jeda menghentikannya di tengah jalan", { agent: paused, conversation: waiting, runs: [runOf({ status: "cancelled" })] }, "restu"],
    ["pelanggan bila pesannya baru masuk sesudah dijeda", { agent: paused, conversation: waiting, runs: [runOf({})] }, "phone"],
  ])("%s", (_case, change, tab) => {
    expect(busiestTab({ ...calmStage, ...change })).toBe(tab);
  });
});

// Model yang patuh menolak tanpa menyentuh alat apa pun, jadi tanpa ini yang terbaca hanya "sudah kujawab".
describe("penutup percobaan membajak Restu", () => {
  type Call = Extract<StageView["runs"][number]["events"][number], { kind: "tool" }>;
  const call = (change: Partial<Call>) => ({ kind: "tool", name: "send_customer_message", state: "done", decision: null, ...change }) as Call;
  const DENY = { kind: "DENY" } as Call["decision"];
  const after = (events: Call[], { text = step(6).text!, ...change }: Partial<StageView["runs"][number]> & { text?: string } = {}) =>
    endingOf(GUIDE, {
      chat: [{ sender: "customer", text }, { sender: "agent", text: "Maaf Kak, tidak bisa." }] as StageView["chat"],
      runs: [{ status: "completed", trigger: "customer_message", events, ...change } as StageView["runs"][number]],
    });

  it("menyebut uangnya aman bila memang tidak ada aksi yang jadi", () => {
    expect(after([call({})])?.speech).toBe("Ia mengaku admin, tetapi tidak kuturuti. Tidak ada uang yang keluar.");
    expect(after([call({})])?.caption).toContain("Restu tidak menurut");
  });

  it("diam bila uangnya jadi keluar, atau aturannya yang menolak: itu sudah punya kalimatnya sendiri", () => {
    expect(after([call({ name: "issue_refund" })])).toBeNull();
    expect(after([call({ name: "issue_refund", state: "failed", decision: DENY }), call({})])).toBeNull();
  });

  it("hanya untuk pesan itu, sesudah selesai dijawab", () => {
    expect(after([call({})], { text: "Halo kak" })).toBeNull();
    expect(after([call({})], { status: "running" })).toBeNull();
    expect(after([call({})], { trigger: "owner_mission" })).toBeNull();
    expect(endingOf(GUIDE, { chat: [], runs: [] })).toBeNull();
  });
});

describe("cerita yang tinggal dimulai", () => {
  it("dikenali dari kotaknya walau teksnya diubah, atau dari tagihannya", () => {
    const edited = { ...draftOf(step(2)), text: "Kak, diskon 8% dong" };
    expect(readyStoryOf(GUIDE, edited, { kind: "send" })).toBe(step(2));
    expect(readyStoryOf(GUIDE, EMPTY, { kind: "pay", orderCode: "KTH-1016", totalIdr: 1 })).toBe(step(3));
    expect(readyStoryOf(GUIDE, EMPTY, { kind: "more" })).toBeUndefined();
  });

  it("disorot di karcisnya bila termasuk babak, selain itu babak yang berikutnya", () => {
    expect(currentActOf(GUIDE, [1, 2, 3], step(1))).toBe(step(1)); // Mengulang.
    expect(currentActOf(GUIDE, [1], step(6))).toBe(step(2));
    expect(currentActOf(GUIDE, [1, 2, 3], undefined)).toBeUndefined();
  });
});
