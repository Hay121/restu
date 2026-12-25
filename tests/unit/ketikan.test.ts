import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { ChatFooter } from "@/ui/console/chat-actions";
import { MissionDesk } from "@/ui/console/mission-desk";
import { useOwnerAct } from "@/ui/console/use-owner-act";
import type { CardApproval } from "@/ui/stage/card-frame";
import { QuestionCard } from "@/ui/stage/question-card";
import { RejectForm } from "@/ui/stage/reject-form";
import { useDraft } from "@/ui/use-draft";
import { markupOf } from "./stage-view";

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

  it("tanpa kunci tidak disimpan", () => {
    writerOf()("Halo");
    expect(stored.size).toBe(0);
  });

  it("tetap bisa ditulis bila peramban memblokir penyimpanannya", () => {
    vi.stubGlobal("window", {
      get sessionStorage() {
        throw new DOMException("Diblokir", "SecurityError");
      },
    });
    expect(() => writerOf("percakapan-1")("Halo")).not.toThrow();
  });
});

// Kuncinya id yang ditulisi, supaya ketikan satu toko tidak muncul di toko lain.
describe("tiap isian pemilik menyimpan ketikannya", () => {
  const chat = { id: "percakapan-1", customerId: "dimas", customerName: "Dimas Aryo", isTakenOver: true, unanswered: [], activity: "idle" as const };
  const question: CardApproval = {
    id: "kartu-1", status: "pending", customerId: "dimas", customerName: "Dimas Aryo", isQuestion: true, reason: null, ruleId: "TANYA", policyReason: "Hanya kamu yang tahu.",
    minutesLeft: 28, newMessages: [], decidedAt: null, change: null, note: null, outcome: null,
    card: { title: "Bisa pakai pita merah?", button: "Kirim jawaban", risk: "sedang", undo: "", impact: [], evidence: [], quote: null, form: { field: "answer", options: [] } },
  };
  const never = async () => null;

  it.each<[string, string, () => string]>([
    ["balasan", "percakapan-1", () => markupOf(ChatFooter, { chat, isPaused: false })],
    ["perintah misi", "toko-1", () => markupOf(MissionDesk, { customerId: "dimas", storeSlug: "toko-1", templates: MISSION_TEMPLATES, isBusy: false, children: null })],
    ["jawaban kartu", "kartu-1", () => markupOf(QuestionCard, { approval: question, isFirst: true, onDecide: never, source: null })],
    ["alasan menolak", "kartu-1", () => markupOf(RejectForm, { draftKey: "kartu-1", isAboutPrice: false, reader: "", isSending: false, onReject: never, onCancel: () => {} })],
  ])("%s", (_name, key, render) => {
    vi.mocked(useDraft).mockClear();
    render();
    expect(vi.mocked(useDraft).mock.calls).toEqual([[key]]);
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
