import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { ToolEvent, Trace } from "@/agent/trace/read";
import { Desk } from "@/ui/stage/desk";
import { TracePanel } from "@/ui/stage/trace-panel";

const event: ToolEvent = {
  kind: "tool", id: "p1", name: "check_shipping_rates", label: "Cek ongkir", source: "kurir", isSimulated: false,
  sentence: "Ongkir ke 60281", reason: "Perlu ongkir.", decision: null, approval: null, state: "failed", problem: null, durationMs: 5, args: {}, output: null,
};
const run: Trace = {
  id: "r1", goal: "Menjawab pesan Yoga", status: "completed", plan: [], mandateVersion: 1, summary: null, error: null,
  startedAt: "2026-12-24T05:00:00.000Z", finishedAt: "2026-12-24T05:00:04.000Z", models: ["uji"], tokens: 0, events: [],
};
const textOf = (element: ReactElement) => renderToStaticMarkup(element).replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ");
const showRuns = (runs: Trace[], isLoading = false) => textOf(createElement(TracePanel, { runs, isLoading }));
const show = (change: Partial<ToolEvent>) => showRuns([{ ...run, events: [{ ...event, ...change }] }]);
const showDesk = (change: Partial<Trace> | null, isLoading = false) =>
  textOf(
    createElement(Desk, {
      ownerName: "Rina",
      customerId: "yoga",
      customerName: "Yoga",
      approvals: [],
      orders: [],
      latestRun: change ? { ...run, ...change } : undefined,
      isWorking: false,
      isLoading,
      onDecide: async () => null,
      onOpenChat: () => {},
    }),
  );

const failure = (code: string, message: string) => ({ code, message, retryable: false });

it("menyebut sebab kegagalan yang terjadi sebelum mesin kebijakan ditanya", () => {
  expect(show({ problem: failure("NOT_DELIVERABLE", "Cold brew hanya bisa dikirim instan.") })).toContain("Tidak berhasil: Cold brew hanya bisa dikirim instan.");
});

it("menyebut penolakan kebijakan satu kali", () => {
  const reason = "Pelanggan ini diblokir.";
  const shown = show({ decision: { kind: "DENY", ruleId: "MND-MSG", reason }, problem: failure("POLICY_DENIED", reason) });
  expect(shown.split(reason)).toHaveLength(2);
});

it("tidak menampilkan pesan teknis saat isian dari AI salah", () => {
  const shown = show({ problem: failure("INVALID_ARGS", "✖ Invalid input: expected string, received undefined") });
  expect(shown).not.toContain("Invalid input");
  expect(shown).toContain("dikembalikan ke AI");
});

it("menyebut sebab run yang gagal, dan tidak menyisakan kotak rencana yang kosong", () => {
  const failed = { ...run, status: "failed" as const, error: "jatah AI hari ini sudah habis" };
  expect(showRuns([failed])).toContain("jatah AI hari ini sudah habis");
  expect(renderToStaticMarkup(createElement(TracePanel, { runs: [failed], isLoading: false }))).not.toContain("Rencana");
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
  const approval = { status: "approved" as const, time: "12.00", change: null, note: null };
  expect(showDesk({ events: [event] })).toContain("Dikerjakan otomatis");
  expect(showDesk({ events: [{ ...event, approval }] })).toContain("Selesai dengan restumu");
  expect(showDesk({ events: [{ ...event, approval: { ...approval, status: "rejected" } }] })).toContain("Dikerjakan otomatis");
});

it("run yang dihentikan menyebut sebabnya", () => {
  expect(showDesk({ status: "cancelled", error: "waktu restu habis" })).toContain("Restu berhenti karena waktu restu habis.");
});
