import { describe, expect, it } from "vitest";
import type { ToolEvent } from "@/agent/trace/read";
import type { OpenedTrace, RunRow } from "@/agent/trace/runs";
import { isUnaided, RUN_GROUPS } from "@/ui/console/run-groups";
import { RunList } from "@/ui/console/run-list";
import { TraceView } from "@/ui/console/trace-view";
import { jsonLines } from "@/ui/trace/print-json";
import { RunFacts } from "@/ui/trace/run";
import { RunSteps } from "@/ui/trace/steps";
import { markupOf, textOf } from "./stage-view";

const now = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB
const row: RunRow = {
  id: "r1", goal: "Menjawab pesan Dimas Aryo", trigger: "customer_message", status: "completed", error: null, summary: null,
  startedAt: new Date("2026-12-25T07:00:00Z"), finishedAt: new Date("2026-12-25T07:00:04Z"), approvals: [], isDenied: false,
};

describe("daftar Jejak", () => {
  const list = (change: Partial<RunRow> = {}) => markupOf(RunList, { runs: [{ ...row, ...change }], now });

  it("menyebut tujuan, pemicu, jam, akhirnya, dan lamanya", () => {
    expect(textOf(list())).toContain("Menjawab pesan Dimas Aryo Pesan pelanggan, 14.00. Selesai dalam 4,0 detik.");
    expect(list()).toContain('href="/jejak/r1"');
    const mission = textOf(list({ trigger: "owner_mission", status: "running", finishedAt: null, startedAt: new Date("2026-12-24T07:00:00Z") }));
    expect(mission).toContain("Perintahmu, 24 Des. Berjalan.");
  });

  // “Selesai” saja menyesatkan bila perintahnya ternyata tidak bisa dikerjakan.
  it("menyebut hasilnya, karena selesai belum tentu berarti dikerjakan", () => {
    const summary = "Perintah itu belum bisa kukerjakan. Tidak ada yang berubah.";
    expect(textOf(list({ trigger: "owner_mission", goal: "Naikkan harga semua kopi", summary }))).toContain(`Naikkan harga semua kopi ${summary} Perintahmu, 14.00. Selesai dalam 4,0 detik.`);
  });

  it("yang sedang menunggu kartu berikutnya tidak disebut sudah direstui", () => {
    const decided = { status: "approved", isQuestion: false } as const, waiting = { status: "pending", isQuestion: false } as const;
    const first = (approvals: RunRow["approvals"]) => textOf(list({ status: "waiting_approval", finishedAt: null, approvals }));
    expect(first([decided, waiting])).toMatch(/14\.00\. Perlu restu Direstui/);
    expect(first([{ ...decided, status: "rejected" }, waiting])).toMatch(/14\.00\. Perlu restu Ditolak/);
    expect(first([decided]), "kartunya baru saja diputuskan").toMatch(/14\.00\. Menunggu restumu\. Direstui/);
  });

  it("menandai restu dan larangan dengan warna kendalinya, dan yang gagal dengan sebabnya", () => {
    expect(textOf(list({ approvals: [{ status: "approved", isQuestion: false }], isDenied: true }))).toMatch(/Direstui .*Dilarang aturan/);
    expect(textOf(list({ approvals: [{ status: "pending", isQuestion: true }] }))).toContain("Perlu jawaban");
    expect(textOf(list({ status: "failed", error: "jatah AI habis" }))).toContain("Gagal setelah 4,0 detik karena jatah AI habis.");
    expect(textOf(list())).not.toMatch(/Otomatis|Direstui|Dilarang/);
  });
});

describe("saringan Jejak", () => {
  const approved = { ...row, approvals: [{ status: "approved" as const, isQuestion: false }] };
  const keysOf = (run: RunRow) => RUN_GROUPS.filter(({ holds }) => holds(run)).map(({ key }) => key);

  it("mengelompokkan menurut siapa yang ikut menentukan hasilnya", () => {
    expect(keysOf(row)).toEqual([]);
    expect(keysOf({ ...row, status: "waiting_approval", finishedAt: null, approvals: [{ status: "pending", isQuestion: false }] })).toEqual(["menunggu"]);
    expect(keysOf({ ...approved, isDenied: true })).toEqual(["diputuskan", "larangan"]);
    expect(keysOf({ ...row, status: "cancelled", approvals: [{ status: "expired", isQuestion: false }] })).toEqual(["terhenti"]);
  });

  it("yang disebut tidak menyita waktu pemilik hanya yang selesai tanpa kartu dan tanpa larangan", () => {
    expect(isUnaided(row)).toBe(true);
    for (const run of [approved, { ...row, isDenied: true }, { ...row, status: "failed" as const }, { ...row, status: "running" as const, finishedAt: null }]) expect(isUnaided(run)).toBe(false);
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
    for (const text of ["Dimulai oleh Pesan pelanggan", "Waktu 25 Des 2026, 14.00 WIB, selama 4,0 detik", "Rencana", "Tampilan teknis"]) expect(shown).toContain(text);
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
