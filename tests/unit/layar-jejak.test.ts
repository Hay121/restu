import { describe, expect, it } from "vitest";
import type { ToolEvent } from "@/agent/trace/read";
import type { OpenedTrace, RunRow } from "@/agent/trace/runs";
import { RunList } from "@/ui/console/run-list";
import { TraceView } from "@/ui/console/trace-view";
import { looksOf } from "@/ui/trace/look";
import { jsonLines } from "@/ui/trace/print-json";
import { RunFacts } from "@/ui/trace/run";
import { RunSteps } from "@/ui/trace/steps";
import { markupOf, textOf } from "./stage-view";

const row: RunRow = {
  id: "r1", goal: "Menjawab pesan Dimas Aryo", trigger: "customer_message", status: "completed", error: null, summary: null,
  startedAt: new Date("2026-12-25T07:00:00Z"), finishedAt: new Date("2026-12-25T07:00:04Z"), approvals: [], isDenied: false,
};

describe("daftar Jejak", () => {
  const list = (change: Partial<RunRow> = {}) => markupOf(RunList, { runs: [{ ...row, ...change }] });
  const approved: RunRow["approvals"][number] = { status: "approved", isQuestion: false, title: "Beri diskon 20%" };
  const pending: RunRow["approvals"][number] = { status: "pending", isQuestion: false, title: "Batalkan pesanan KTH-1017" };

  it("menyebut siapa yang dijawab, hasilnya, dan jamnya, di bawah harinya", () => {
    expect(textOf(list({ summary: "Tagihan KTH-1016 terkirim." }))).toMatch(/Jumat, 25 Des 2026 Menjawab pesan Dimas Aryo Tagihan KTH-1016 terkirim\. 25 Des 14\.00/);
    expect(list()).toContain('href="/jejak/r1"');
    const mission = textOf(list({ trigger: "owner_mission", goal: "Tagih yang belum dibayar.", status: "running", finishedAt: null }));
    expect(mission).toContain("Tagih yang belum dibayar Perintahmu. Berjalan");
  });

  it("tiap hari punya lembarnya sendiri", () => {
    const at = (id: string, time: string) => ({ ...row, id, startedAt: new Date(time) });
    const html = markupOf(RunList, { runs: [at("r3", "2026-12-25T07:00:00Z"), at("r2", "2026-12-25T01:00:00Z"), at("r1", "2026-12-24T16:59:00Z")] });
    expect(html.match(/<h2[^>]*>[^<]*/g)?.map((heading) => heading.replace(/.*>/, ""))).toEqual(["Jumat, 25 Des 2026", "Kamis, 24 Des 2026"]);
  });

  // “Selesai” saja menyesatkan bila perintahnya ternyata tidak bisa dikerjakan.
  it("menyebut hasilnya, karena selesai belum tentu berarti dikerjakan", () => {
    const summary = "Perintah itu belum bisa kukerjakan. Tidak ada yang berubah.";
    expect(textOf(list({ trigger: "owner_mission", goal: "Naikkan harga semua kopi", summary }))).toContain(`Naikkan harga semua kopi Perintahmu. ${summary}`);
  });

  it("selama menunggu, yang disebut permintaannya, dan yang sudah direstui tidak didahulukan", () => {
    const shown = (approvals: RunRow["approvals"]) => textOf(list({ status: "waiting_approval", finishedAt: null, approvals }));
    expect(shown([approved, pending])).toMatch(/Dimas Aryo Batalkan pesanan KTH-1017 Perlu restu Direstui/);
    expect(shown([{ ...approved, status: "rejected" }, pending])).toMatch(/Perlu restu Ditolak/);
    expect(shown([{ ...pending, isQuestion: true }])).toContain("Perlu jawaban");
    expect(shown([approved]), "kartunya baru saja diputuskan").not.toMatch(/Perlu restu|Beri diskon/);
  });

  it("menandai restu dan larangan dengan warna kendalinya, dan yang gagal dengan sebabnya", () => {
    expect(textOf(list({ approvals: [approved], isDenied: true }))).toMatch(/Direstui .*Dilarang aturan/);
    expect(textOf(list({ status: "failed", error: "jatah AI habis" }))).toMatch(/Berhenti karena jatah AI habis\. Gagal/);
    expect(textOf(list())).not.toMatch(/Otomatis|Direstui|Dilarang|Selesai/);
  });
});

describe("kendali yang ditemui satu pekerjaan", () => {
  const labels = (...calls: Parameters<typeof looksOf>[0]) => looksOf(calls).map(({ label }) => label);
  const allowed = { decision: { kind: "ALLOW" as const }, approval: null }, denied = { decision: { kind: "DENY" as const }, approval: null };
  const card = (status: "pending" | "approved") => ({ decision: { kind: "REQUIRE_APPROVAL" as const }, approval: { status, isQuestion: false } });

  it("yang otomatis tidak disebut, yang sama cukup sekali, dan yang masih menunggu paling dulu", () => {
    expect(labels(allowed, allowed)).toEqual([]);
    expect(labels(allowed, denied, card("approved"), denied, card("pending"))).toEqual(["Perlu restu", "Dilarang aturan", "Direstui"]);
  });
});

it("JSON di tampilan teknis tetap sah, dan satu barang cukup satu baris", () => {
  const value = { items: [{ sku: "KTH-HLM-200", qty: 5 }, { sku: "KTH-GAR-250", qty: 1 }], note: null, tags: [], pair: [1, 2], address: "Jl. \"Merpati\" No. 7" };
  const lines = jsonLines(value).map(({ text }) => text);
  expect(JSON.parse(lines.join("\n"))).toEqual(value);
  expect(lines).toContain('{ "sku": "KTH-HLM-200", "qty": 5 },');
  expect(jsonLines("teks")).toEqual([{ depth: 0, text: '"teks"' }]);
});

describe("satu Jejak", () => {
  const event: ToolEvent = {
    kind: "tool", id: "p1", at: "2026-12-25T07:00:01.000Z", name: "check_shipping_rates", label: "Cek ongkir", source: "kurir", isSimulated: true, sentence: "Ongkir ke 12810", unsent: null,
    reason: "Pelanggan minta total.", decision: { kind: "ALLOW", ruleId: "BACA", mandateVersion: 3 }, approval: null, state: "done", problem: null, durationMs: 120, args: { postal_code: "12810" }, output: null,
  };
  const trace: OpenedTrace = {
    id: "r1", trigger: "customer_message", goal: "Menjawab pesan Sari", status: "completed", plan: [{ title: "Cek ongkir", status: "done" }], mandateVersion: 3, summary: null, error: null,
    startedAt: "2026-12-25T07:00:00.000Z", finishedAt: "2026-12-25T07:00:04.000Z", models: ["uji"], tokens: 1_200, files: [], events: [event], time: "25 Des 2026, 14.00 WIB, selama 4,0 detik", conversationId: "c1", customerName: "Sari",
  };
  const view = (change: Partial<OpenedTrace> = {}) => textOf(markupOf(TraceView, { trace: { ...trace, ...change } }));

  it("menyebut fakta run, rencananya, lalu tiap langkah dengan kendali dan alasannya", () => {
    const shown = view();
    for (const text of ["Dimulai karena pesan pelanggan", "Waktu 25 Des 2026, 14.00 WIB, selama 4,0 detik", "Rencana", "Tampilan teknis"]) expect(shown).toContain(text);
    expect(shown).toMatch(/Otomatis Cek ongkir Ongkir ke 12810 Pelanggan minta total\./);
    expect(shown).not.toContain("postal_code"); // Rincian teknis baru tampil sesudah sakelarnya dinyalakan.
  });

  it("istilah mesin baru tampil di tampilan teknis, lengkap dengan isian dan aturannya", () => {
    const technical = [RunFacts, RunSteps].map((part) => textOf(markupOf(part, { ...trace, isTechnical: true }))).join(" ");
    for (const text of ["Model uji", "Token 1.200", "Batas Kuasa versi 3", "check_shipping_rates", "Aturan BACA", "Durasi 120 ms", "postal_code&quot;: &quot;12810"]) {
      expect(view()).not.toContain(text);
      expect(technical).toContain(text);
    }
  });

  // Yang dicari orang di sini aturan dan nilai langkah yang ditahan. Isian langkah lain bisa belasan layar panjangnya.
  it("isian dan hasilnya terlipat, kecuali di langkah yang ditanyakan, dilarang, atau gagal", () => {
    const isOpen = (change: Partial<ToolEvent>) => /<details[^>]* open=""/.test(markupOf(RunSteps, { ...trace, events: [{ ...event, ...change }], isTechnical: true }));
    const rule = { ruleId: "MND-DISC", reason: "Di atas batas.", mandateVersion: 3 };
    expect(isOpen({})).toBe(false);
    expect(isOpen({ decision: { kind: "REQUIRE_APPROVAL", ...rule } })).toBe(true);
    expect(isOpen({ decision: { kind: "DENY", ...rule } })).toBe(true);
    expect(isOpen({ state: "failed", problem: { code: "INTERNAL", message: "Kurir tidak menjawab.", retryable: false } })).toBe(true);
  });

  it("run yang tidak menyusun rencana tidak menampilkan rencana kosong", () => {
    expect(view({ plan: [] })).not.toContain("Rencana");
  });
});
