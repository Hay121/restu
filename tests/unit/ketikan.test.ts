import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { ChatFooter } from "@/ui/console/chat-actions";
import { MissionDesk } from "@/ui/console/mission-desk";
import { useOwnerAct } from "@/ui/console/use-owner-act";
import { OwnerNotes } from "@/ui/mandate/owner-notes";
import { BulkCard } from "@/ui/stage/bulk-card";
import type { CardApproval } from "@/ui/stage/card-frame";
import { QuestionCard } from "@/ui/stage/question-card";
import { RejectForm } from "@/ui/stage/reject-form";
import { useDraft } from "@/ui/use-draft";
import { remembered } from "./live-view";
import { markupOf, textOf } from "./stage-view";

vi.mock("react", async (original) => {
  const { useState, useSyncExternalStore } = await import("./live-view");
  return { ...(await original<object>()), useState, useSyncExternalStore };
});
// Layarnya tidak pernah selesai dimuat ulang, seperti saat penyegarannya gagal.
vi.mock("@/ui/console/use-refresh", () => ({ useRefresh: () => () => new Promise<void>(() => {}) }));
vi.mock("@/ui/use-draft", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/ui/use-draft")>();
  return { ...real, useDraft: vi.fn(real.useDraft) };
});

const stored = new Map<string, string>();
const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, text: string) => void stored.set(key, text), removeItem: (key: string) => void stored.delete(key) };

beforeEach(() => {
  stored.clear();
  vi.stubGlobal("window", { sessionStorage: storage });
});
afterEach(() => vi.unstubAllGlobals());

function resultOf<T>(useHook: () => T): T {
  const results: T[] = [];
  renderToStaticMarkup(createElement(() => void results.push(useHook())));
  return results[0]!;
}
const writerOf = (key?: string) => resultOf(() => useDraft(key))[1];

describe("ketikan yang belum terkirim", () => {
  it("disimpan menurut kuncinya, dan dihapus begitu kotaknya kosong", () => {
    writerOf("percakapan-1")("Halo Dimas");
    writerOf("percakapan-2")("Halo Sari");
    expect([...stored.values()]).toEqual(["Halo Dimas", "Halo Sari"]);
    writerOf("percakapan-1")("");
    expect([...stored.values()]).toEqual(["Halo Sari"]);
    expect([...stored.keys()][0]).toContain("percakapan-2");
  });

  it("tampil lagi sesudah halamannya dimuat ulang", () => {
    writerOf("percakapan-1")("Halo Dimas");
    expect(resultOf(() => useDraft("percakapan-1"))[0]).toBe("Halo Dimas");
  });

  it("tanpa kunci hanya ada di layarnya, tidak disimpan", () => {
    const field = remembered(() => resultOf(() => useDraft()));
    field()[1]("Halo");
    expect(field()[0]).toBe("Halo");
    expect(stored.size).toBe(0);
  });

  it("tetap bisa ditulis bila peramban memblokir penyimpanannya", () => {
    vi.stubGlobal("window", {
      get sessionStorage() {
        throw new DOMException("Diblokir", "SecurityError");
      },
    });
    const field = remembered(() => resultOf(() => useDraft("percakapan-1")));
    field()[1]("Halo");
    expect(field()[0]).toBe("Halo");
  });
});

// Kuncinya id yang ditulisi, supaya ketikan satu toko tidak muncul di toko lain.
describe("tiap isian pemilik menyimpan ketikannya", () => {
  const chat = { id: "percakapan-1", customerId: "dimas", customerName: "Dimas Aryo", isBlocked: false, isTakenOver: true, unanswered: [], activity: "idle" as const, openTask: null };
  const question: CardApproval = {
    id: "kartu-1", status: "pending", customerId: "dimas", customerName: "Dimas Aryo", isQuestion: true, isProposal: false, canSaveNote: true, reason: null, ruleId: "TANYA", policyReason: "Hanya kamu yang tahu.",
    minutesLeft: 28, minutesGiven: 30, newMessages: [], decidedAt: null, asked: null, change: null, note: null, outcome: null,
    card: { title: "Bisa pakai pita merah?", button: "Kirim jawaban", risk: "sedang", undo: "", impact: [], evidence: [], quote: null, form: { field: "answer", options: [] } },
  };
  const recipient = (orderCode: string, customerName: string) => ({ orderCode, customerName, about: "Belum dibayar", lastContact: null, totalIdr: 0, status: "awaiting_payment" as const });
  const bulkForm = {
    field: "messages" as const,
    value: [{ order_code: "KTH-1012", text: "Halo Bu Ratna", payment_link: true }, { order_code: "KTH-1014", text: "Halo Kak Fajar", payment_link: true }],
    recipients: [recipient("KTH-1012", "Bu Ratna"), recipient("KTH-1014", "Fajar Nugroho")],
  };
  const bulk = { form: bulkForm, approval: { ...question, isQuestion: false, isProposal: false, card: { ...question.card, button: "Kirim", form: bulkForm } }, isFirst: true, onDecide: async () => null, source: null };
  const never = async () => null;

  it.each<[string, string, () => string]>([
    ["balasan", "percakapan-1", () => markupOf(ChatFooter, { chat, isPaused: false })],
    ["perintah misi", "toko-1", () => markupOf(MissionDesk, { customerId: "dimas", storeSlug: "toko-1", templates: MISSION_TEMPLATES, isBusy: false, children: null })],
    ["Catatan Pemilik", "toko-1-catatan", () => markupOf(OwnerNotes, { notes: [], max: 20, maxLength: 200, draftKey: "toko-1-catatan" })],
    ["jawaban kartu", "kartu-1", () => markupOf(QuestionCard, { approval: question, isFirst: true, onDecide: never, source: null })],
    ["suntingan pesan massal", "kartu-1-pesan", () => markupOf(BulkCard, bulk)],
    ["alasan menolak", "kartu-1", () => markupOf(RejectForm, { draftKey: "kartu-1", isAboutPrice: false, canSaveNote: true, reader: "", isSending: false, onReject: never, onCancel: () => {} })],
  ])("%s", (_name, key, render) => {
    vi.mocked(useDraft).mockClear();
    render();
    expect(vi.mocked(useDraft).mock.calls).toEqual([[key]]);
  });

  it("alasannya baru bisa disimpan sebagai catatan sesudah ada isinya", () => {
    const boxWith = (typed: string) => {
      vi.mocked(useDraft).mockReturnValueOnce([typed, () => {}]);
      return markupOf(RejectForm, { isAboutPrice: true, canSaveNote: true, reader: "", isSending: false, onReject: never, onCancel: () => {} }).match(/<input[^>]*type="checkbox"[^>]*>/)?.[0];
    };
    expect(boxWith("  ")).toContain("disabled");
    expect(boxWith("Stok menipis")).not.toContain("disabled");
  });

  it("suntingan pesan massal yang tersimpan tampil lagi, tanpa merebut fokus", () => {
    const saved = JSON.stringify({ "KTH-1012": { isDropped: true }, "KTH-1014": { text: "Halo Fajar, masih jadi?" } });
    vi.mocked(useDraft).mockReturnValueOnce([saved, () => {}]);
    const html = markupOf(BulkCard, bulk);
    expect(textOf(html)).toMatch(/Bu Ratna tidak dikirimi\. .*Tetap kirim .*Halo Fajar, masih jadi\?/);
    expect(textOf(html)).not.toMatch(/Halo Bu Ratna|Halo Kak Fajar/);
    expect(textOf(html)).toContain("Kirim 1 pesan");
    expect(html).not.toContain("autofocus");
  });
});

// Kalau layarnya gagal dimuat ulang sesudah balasannya terkirim, ketikan yang masih tersimpan akan muncul lagi dan bisa
// terkirim dua kali.
describe("sesudah dikirim", () => {
  const send = (response: Response) => {
    vi.stubGlobal("fetch", vi.fn(async () => response));
    writerOf("percakapan-1")("Halo Dimas");
    return resultOf(() => useOwnerAct("dimas"))("conversations/percakapan-1/reply", { text: "Halo Dimas" }, "percakapan-1");
  };

  it("yang diterima server langsung dilupakan, tanpa menunggu layarnya", async () => {
    void send(Response.json({}));
    await vi.waitFor(() => expect(stored.size).toBe(0));
  });

  it("yang ditolak tetap tersimpan", async () => {
    expect(await send(Response.json({ error: "Restu sedang dijeda." }, { status: 409 }))).toBe("Restu sedang dijeda.");
    expect([...stored.values()]).toEqual(["Halo Dimas"]);
  });
});
