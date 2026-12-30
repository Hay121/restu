import { describe, expect, it } from "vitest";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import type { StageView } from "@/agent/trace/stage";
import { TOOLS } from "@/agent/tools/registry";
import { GUIDE } from "@/domain/demo/scenarios";
import { isPresenting, stagePath } from "@/lib/presentation";
import { captionOf, STEP } from "@/ui/stage/caption";
import { Stage } from "@/ui/stage/stage";
import { calmStage, markupOf, textOf } from "./stage-view";

type Decision = NonNullable<ToolEvent["decision"]>;
type Approval = NonNullable<ToolEvent["approval"]>;
const call = (name: string, change: Partial<ToolEvent> = {}): ToolEvent => ({
  kind: "tool", id: name, at: "2026-12-24T07:00:00.000Z", name, label: "Beri diskon", source: null, isSimulated: false, sentence: "Diskon 20% untuk KTH-1016", unsent: null, reason: null,
  decision: null, approval: null, state: "done", problem: null, durationMs: 5, args: {}, output: null, ...change,
});
const decision = (kind: Decision["kind"], reason: string): Decision => ({ kind, reason, ruleId: "MND-DISC", mandateVersion: 1 });
const card = (status: Approval["status"], change: Partial<Approval> = {}): Pick<ToolEvent, "approval" | "decision"> => ({
  approval: { id: "a1", status, isQuestion: false, time: "14.02", change: null, note: null, ...change },
  decision: decision("REQUIRE_APPROVAL", "Di atas batas diskon otomatis 10%."),
});
const failed = (code: string): Partial<ToolEvent> => ({ state: "failed", problem: { code, message: "", retryable: false } });
const allowed = { decision: decision("ALLOW", "") };
const run = (events: Trace["events"], change: Partial<Trace> = {}): Trace => ({
  id: "r1", trigger: "customer_message", goal: "Menjawab pesan Dimas", status: "running", plan: [], mandateVersion: 1, summary: null, error: null,
  startedAt: "2026-12-24T05:00:00.000Z", finishedAt: null, models: [], tokens: 0, files: [], events, ...change,
});
const caption = (events: Trace["events"], change?: Partial<Trace>, stage?: Partial<StageView>) => captionOf({ ...calmStage, activity: "working", runs: [run(events, change)], ...stage });

describe("teks penjelas", () => {
  it("setiap alat agen punya kalimatnya, cukup pendek untuk satu baris", () => {
    expect(Object.keys(STEP).sort()).toEqual(TOOLS.map(({ name }) => name).sort());
    for (const text of Object.values(STEP)) {
      expect(text).toMatch(/^[A-Z].*\.$/);
      expect(text.length).toBeLessThanOrEqual(90);
    }
  });

  it("menyebut simulasi, supaya penonton tidak mengira itu layanan sungguhan", () => {
    expect(caption([call("book_courier", { isSimulated: true })])).toBe("Pesanannya sudah lunas. Restu memanggil API kurir untuk memesan penjemputan (simulasi).");
    expect(caption([call("book_courier")])).not.toContain("simulasi");
  });

  it("mengikuti langkah terbaru, dan pembaruan rencana di sela-selanya tidak diceritakan", () => {
    const note = { kind: "note", id: "1", text: "Pesan pelanggan masuk" } as const;
    expect(caption([note])).toContain("Pesan pelanggan masuk.");
    expect(caption([note], { trigger: "owner_mission" })).toContain("Satu perintah dari pemilik.");
    expect(caption([note, call("update_plan")])).toBe(STEP.update_plan);
    expect(caption([note, call("update_plan"), call("search_products"), call("update_plan")])).toBe(STEP.search_products);
  });

  it.each<[string, Partial<ToolEvent>, string]>([
    ["menunggu izin", card("pending"), "Diskon 20% untuk KTH-1016: di atas batas diskon otomatis 10%. Restu berhenti dan minta izin."],
    ["bertanya", card("pending", { isQuestion: true }), "Restu tidak menebak. Ia bertanya dulu kepada pemilik."],
    ["disetujui", card("approved"), "Pemilik menyetujui. Restu melanjutkan."],
    ["dijawab", card("approved", { isQuestion: true }), "Pemilik menjawab. Restu melanjutkan."],
    ["diubah", card("edited_approved", { change: "15%" }), "Pemilik mengubahnya jadi 15%, lalu menyetujui. Restu melanjutkan."],
    ["ditolak", card("rejected"), "Pemilik menolak. Restu mengikuti keputusan itu."],
    ["habis waktu", card("expired"), "Kartunya ditutup tanpa keputusan, jadi tidak ada yang dijalankan."],
    ["dilarang", { decision: decision("DENY", "Diskon 20% dilarang: paling tinggi 15%.") }, "Diskon 20% untuk KTH-1016: diskon 20% dilarang: paling tinggi 15%. Aturan di server menolaknya."],
  ])("%s", (_case, change, expected) => {
    expect(caption([call("apply_discount", change)])).toBe(expected);
  });

  // Agen boleh memanggil beberapa alat dalam satu giliran, tetapi yang mengubah sesuatu dikerjakan satu per satu.
  it.each<[string, Partial<ToolEvent>, Partial<ToolEvent>, string]>([
    ["kartunya menunggu", { ...card("pending"), state: "running" }, { state: "running" }, "Diskon 20% untuk KTH-1016: di atas batas diskon otomatis 10%. Restu berhenti dan minta izin."],
    ["disetujui, dan balasannya menunggu giliran berikutnya", card("approved"), failed("SKIPPED"), "Pemilik menyetujui. Restu melanjutkan."],
    ["ditolak, dan balasannya menunggu giliran berikutnya", { ...card("rejected"), ...failed("REJECTED_BY_OWNER") }, failed("SKIPPED"), "Pemilik menolak. Restu mengikuti keputusan itu."],
    ["diskonnya selesai, dan balasannya sedang dikirim", allowed, { state: "running" }, "Restu membalas pelanggan."],
  ])("dua aksi dalam satu giliran: %s", (_case, first, second, expected) => {
    expect(caption([call("apply_discount", first), call("send_customer_message", { sentence: "Membalas pelanggan", ...second })])).toBe(expected);
  });

  it.each<[string, Partial<ToolEvent>, string]>([
    ["disetujui, lalu gagal dikerjakan", { ...card("approved"), ...failed("PROVIDER_UNAVAILABLE") }, "Diskon 20% untuk KTH-1016: belum berhasil. Restu menyesuaikan langkahnya."],
    ["disetujui, tetapi keadaannya sudah lain", { ...card("approved"), ...failed("STALE") }, "Diskon 20% untuk KTH-1016: keadaannya sudah berubah, jadi tidak dijalankan."],
    ["gagal tanpa kartu", { ...allowed, ...failed("PROVIDER_REJECTED") }, "Diskon 20% untuk KTH-1016: belum berhasil. Restu menyesuaikan langkahnya."],
    ["jawaban penyedianya hilang", { ...allowed, ...failed("PROVIDER_UNCERTAIN") }, "Diskon 20% untuk KTH-1016: hasilnya belum pasti, jadi Restu tidak mengulanginya."],
    ["belum diputuskan aturannya", { state: "running" }, "Diskon 20% untuk KTH-1016: aturannya diperiksa dulu."],
  ])("tidak mengaku berhasil: %s", (_case, change, expected) => {
    expect(caption([call("apply_discount", change)])).toBe(expected);
  });

  it("tidak mengaku menagih sebelum aturannya memutuskan", () => {
    expect(caption([call("create_payment_link", { state: "running", sentence: "Tagihan KTH-1016" })])).toBe("Tagihan KTH-1016: aturannya diperiksa dulu.");
  });

  it.each<[string, Trace["events"], string]>([
    ["direstui, tetapi gagal", [call("issue_refund", { ...card("approved"), ...failed("PROVIDER_REJECTED") })], "Selesai, tetapi aksi yang direstui pemilik belum berhasil."],
    ["direstui, tetapi jawabannya hilang", [call("issue_refund", { ...card("approved"), ...failed("PROVIDER_UNCERTAIN") })], "Selesai, tetapi hasil aksi yang direstui pemilik belum pasti."],
    ["otomatis", [call("send_customer_message")], "Selesai tanpa pemilik perlu turun tangan."],
    ["direstui", [call("apply_discount", card("edited_approved"))], "Selesai, dengan restu pemilik."],
    ["ditolak pemilik", [call("apply_discount", card("rejected"))], "Selesai, mengikuti keputusan pemilik."],
    ["ditolak, lalu usul berikutnya direstui", [call("apply_discount", card("rejected")), call("apply_discount", card("approved"))], "Selesai, dengan restu pemilik."],
    ["habis waktu", [call("apply_discount", card("expired"))], "Selesai. Aksi yang menunggu izin tidak jadi dijalankan."],
    ["ditolak aturan", [call("issue_refund", { label: "Refund", decision: decision("DENY", "Belum dibayar.") })], "Selesai. Aksi “Refund” ditolak aturan di server, jadi tidak dijalankan."],
    ["balasannya sempat ditahan", [call("send_customer_message", { decision: decision("DENY", "Angkanya karangan.") }), call("send_customer_message")], "Selesai tanpa pemilik perlu turun tangan."],
    ["diserahkan", [call("handover_to_human")], "Percakapannya sekarang dipegang pemilik. Restu diam di sana."],
    ["gagal diserahkan", [call("handover_to_human", { state: "failed" })], "Selesai tanpa pemilik perlu turun tangan."],
    ["bukti bayar yang tidak cocok", [call("read_transfer_proof"), call("check_payment_status", { output: { payment: "pending" } }), call("send_customer_message")], "Menurut penyedianya uangnya belum masuk. Gambar bukti saja tidak membuat pesanan lunas."],
    ["bukti bayar yang ternyata benar", [call("read_transfer_proof"), call("check_payment_status", { output: { payment: "paid" } }), call("send_customer_message")], "Selesai tanpa pemilik perlu turun tangan."],
  ])("akhirnya: %s", (_case, events, expected) => {
    expect(caption(events, { status: "completed" }, { activity: "idle" })).toBe(expected);
  });

  it("rencana yang ada gagalnya tidak disebut selesai begitu saja", () => {
    const plan = [{ title: "Baca berkas stok", status: "failed" as const }];
    expect(caption([], { status: "completed", plan }, { activity: "idle" })).toBe("Selesai, tetapi ada langkah yang belum berhasil.");
  });

  it("yang menunggu restu didahulukan dari pekerjaan lain yang baru selesai", () => {
    const mission = run([call("send_bulk_messages", card("pending"))], { id: "r2", trigger: "owner_mission", status: "waiting_approval" });
    const told = (status: Trace["status"]) => captionOf({ ...calmStage, activity: "idle", runs: [run([call("book_courier")], { status }), mission] });
    expect(told("completed")).toContain("Restu berhenti dan minta izin.");
    expect(told("running")).toBe(STEP.book_courier);
  });

  it("menyebut jeda, sekring, kegagalan, dan yang baru masuk", () => {
    const { agent } = calmStage;
    expect(caption([], {}, { agent: { ...agent, isPaused: true } })).toBe("Pemilik menekan Jeda. Restu berhenti sebelum langkah berikutnya.");
    expect(caption([], {}, { agent: { ...agent, isPaused: true, blownBecause: "Refund otomatis hari ini sudah 5 kali." } })).toContain("Sekring putus");
    expect(caption([], { status: "failed", error: "model AI tidak menjawab" }, { activity: "stuck" })).toBe("Restu berhenti karena model AI tidak menjawab.");
    expect(caption([], { status: "cancelled", error: "percakapannya diambil alih" }, { activity: "idle" })).toBe("Restu berhenti karena percakapannya diambil alih.");
    expect(caption([], { status: "completed" })).toBe("Ada yang baru masuk. Restu mulai bekerja.");
    expect(captionOf(calmStage)).toBe("Satu toko dari tiga sisi: pelanggan, pemilik, dan langkah Restu.");
  });
});

describe("mode presentasi", () => {
  const markup = (wanted: boolean, initial = calmStage) =>
    markupOf(Stage, { initial, storeName: "Kopi Tepi Hujan", ownerName: "Rina", isShared: false, guide: GUIDE, isPresenting: wanted, header: null, children: null });
  const show = (...input: Parameters<typeof markup>) => textOf(markup(...input));

  it("hanya menyala bila diminta di alamatnya, dan ikut terbawa ke Panggung", () => {
    expect([isPresenting({ presentasi: "1" }), isPresenting({ presentasi: "0" }), isPresenting({})]).toEqual([true, false, false]);
    expect([stagePath(new URLSearchParams("presentasi=1")), stagePath(new URLSearchParams("presentasi=1x")), stagePath(new URLSearchParams())]).toEqual(["/demo?presentasi=1", "/demo", "/demo"]);
  });

  it("menampilkan teks penjelas di Panggung, dan bisa dinyalakan atau dimatikan dari menunya", () => {
    expect(show(true)).toContain("Satu toko dari tiga sisi");
    expect(show(false)).not.toContain("Satu toko dari tiga sisi");
    const switchIn = (wanted: boolean) => markup(wanted).match(/<a [^>]*href="([^"]*)"[^>]*>(?:(?!<\/a>).)*?(\w+) Mode Presentasi/s)?.slice(1);
    expect([switchIn(true), switchIn(false)]).toEqual([["/demo", "Matikan"], ["/demo?presentasi=1", "Nyalakan"]]);
  });

  // Penontonnya membaca kalimat besarnya. Ucapan Restu untuk yang memegang tetikusnya.
  it("tiap cerita punya pembukanya sendiri, dan dibaca sebelum ceritanya dimulai", () => {
    for (const { scene } of GUIDE) {
      expect(scene).toMatch(/^[A-Z].*\.$/);
      expect(scene.length).toBeLessThanOrEqual(100);
    }
    const ended = { ...calmStage, runs: [run([call("send_customer_message")], { status: "completed" })] };
    const [, discount] = GUIDE;
    expect(captionOf(ended)).toBe("Selesai tanpa pemilik perlu turun tangan.");
    expect(captionOf(ended, discount)).toBe(discount!.scene);
    expect(captionOf(ended, undefined, "Tidak ada uang yang keluar.")).toBe("Tidak ada uang yang keluar.");
    expect(captionOf({ ...ended, agent: { ...ended.agent, isPaused: true } }, discount), "jedanya lebih penting").toContain("Pemilik menekan Jeda.");
  });

  it("kabar jeda tidak ditampilkan dua kali", () => {
    const paused = { ...calmStage, agent: { ...calmStage.agent, isPaused: true } };
    const times = (shown: string) => shown.split("Tidak ada aksi yang berjalan sampai kamu menyalakannya lagi.").length - 1;
    // Sekali untuk mata, sekali untuk pembaca layar. Di Mode Presentasi yang tampil teks penjelasnya.
    expect([times(show(false, paused)), times(show(true, paused))]).toEqual([2, 1]);
    expect(show(true, paused)).toContain("Pemilik menekan Jeda.");
  });
});
