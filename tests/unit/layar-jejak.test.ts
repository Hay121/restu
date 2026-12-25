import { describe, expect, it } from "vitest";
import type { ToolEvent } from "@/agent/trace/read";
import type { OpenedTrace, RunRow } from "@/agent/trace/runs";
import { RunList } from "@/ui/console/run-list";
import { TraceView } from "@/ui/console/trace-view";
import { markupOf, textOf } from "./stage-view";

const now = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB
const row: RunRow = {
  id: "r1", goal: "Menjawab pesan Dimas Aryo", trigger: "customer_message", status: "completed", error: null,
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

  it("menandai restu dan larangan dengan warna kendalinya, dan yang gagal dengan sebabnya", () => {
    expect(textOf(list({ approvals: [{ status: "approved", isQuestion: false }], isDenied: true }))).toMatch(/Direstui .*Dilarang aturan/);
    expect(textOf(list({ approvals: [{ status: "pending", isQuestion: true }] }))).toContain("Perlu jawaban");
    expect(textOf(list({ status: "failed", error: "jatah AI habis" }))).toContain("Gagal setelah 4,0 detik karena jatah AI habis.");
    expect(textOf(list())).not.toMatch(/Otomatis|Direstui|Dilarang/);
  });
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

  it("menyebut fakta run, rencananya, lalu tiap langkah dengan alasan dan aturannya", () => {
    const shown = view();
    for (const text of ["Pemicu Pesan pelanggan", "Waktu 25 Des 2026, 14.00 WIB, selama 4,0 detik", "Token 1.200", "Batas Kuasa versi 3", "Rencana", "Tampilan teknis"]) expect(shown).toContain(text);
    expect(shown).toMatch(/Cek ongkir Otomatis Ongkir ke 12810 Pelanggan minta total\./);
    expect(shown).not.toContain("postal_code"); // Rincian teknis baru tampil sesudah sakelarnya dinyalakan.
  });

  it("run yang tidak menyusun rencana tidak menampilkan rencana kosong", () => {
    expect(view({ plan: [] })).not.toContain("Rencana");
  });
});
