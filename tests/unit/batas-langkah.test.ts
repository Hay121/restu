import { describe, expect, it } from "vitest";
import { overBudget } from "@/agent/runtime/budget";
import type { NewStep, Step } from "@/agent/runtime/history";

const search = (query: string) => ({ name: "search_products", args: { reason: `Alasan ${Math.random()}.`, query } });
const wrong = (name: string) => ({ name, args: {} });

const question: NewStep[] = [{ type: "user_message", payload: { prompt: "Halo" } }];
const closing: NewStep[] = [{ type: "model", payload: { text: "Selesai.", toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, model: "uji" }, providerRaw: null, durationMs: 0 }];

// Satu giliran model beserta hasil semua panggilannya. Argumen kosong dijawab INVALID_ARGS.
let lastId = 0;
function turn(...wanted: { name: string; args: object }[]): NewStep[] {
  const toolCalls = wanted.map((call) => ({ ...call, id: `p${(lastId += 1)}` }));
  return [
    { type: "model", payload: { text: "", toolCalls, usage: { inputTokens: 0, outputTokens: 0 }, model: "uji" }, providerRaw: null, durationMs: 0 },
    ...toolCalls.map(({ id, name, args }): NewStep => ({
      type: "tool_result",
      callId: id,
      toolName: name,
      durationMs: 0,
      payload: Object.keys(args).length > 0 ? { ok: true, data: {} } : { ok: false, error: { code: "INVALID_ARGS", message: "", retryable: true } },
    })),
  ];
}
const numbered = (...steps: NewStep[][]) => [question, ...steps].flat().map((step, index): Step => ({ ...step, seq: index + 1, createdAt: new Date(index) }));
const check = (...steps: NewStep[][]) => overBudget(numbered(...steps), "customer");

describe("jumlah giliran", () => {
  const busyTurns = (total: number) => Array.from({ length: total }, (_, index) => turn(search(`kopi ${index}`)));

  it("dihentikan sesudah 16 giliran untuk satu pertanyaan", () => {
    expect(check(...busyTurns(15))).toBeNull();
    expect(check(...busyTurns(16))).toMatch(/16 giliran/);
  });

  it("misi boleh sampai 30 giliran, karena menyentuh banyak pesanan", () => {
    expect(overBudget(numbered(...busyTurns(29)), "mission")).toBeNull();
    expect(overBudget(numbered(...busyTurns(30)), "mission")).toMatch(/30 giliran/);
    expect(overBudget(numbered(...busyTurns(16)), "event")).toMatch(/16 giliran/);
  });

  it("dihitung ulang tiap pelanggan bertanya lagi", () => {
    expect(check(...busyTurns(15), question, ...busyTurns(15))).toBeNull();
  });
});

describe("langkah yang berulang", () => {
  it("dihentikan sesudah tiga giliran yang sama, walau alasannya ditulis berbeda", () => {
    expect(check(turn(search("kopi")), turn(search("kopi")))).toBeNull();
    expect(check(turn(search("kopi")), turn(search("kopi")), turn(search("kopi")))).toMatch(/diulang 3 kali/);
  });

  it("dikenali juga bila satu giliran berisi beberapa panggilan", () => {
    const pair = () => turn(search("kopi"), search("keripik"));
    expect(check(pair(), pair(), pair())).toMatch(/diulang 3 kali/);
  });

  it("bukan pengulangan bila pelanggan bertanya lagi di antaranya", () => {
    expect(check(turn(search("kopi")), closing, question, turn(search("kopi")), closing, question, turn(search("kopi")))).toBeNull();
  });
});

describe("argumen yang salah", () => {
  it("boleh diperbaiki dua kali untuk tiap tool", () => {
    expect(check(turn(wrong("search_products")), turn(wrong("search_products"), search("a")))).toBeNull();
    expect(check(turn(wrong("search_products")), turn(wrong("search_products"), search("a")), turn(wrong("search_products"), search("b")))).toMatch(/argumen/);
  });

  // Model belum pernah melihat kesalahannya, jadi belum sempat memperbaiki.
  it("dihitung satu kali untuk satu giliran, walau beberapa panggilannya sama-sama salah", () => {
    expect(check(turn(wrong("search_products"), wrong("search_products"), wrong("search_products")))).toBeNull();
  });

  it("dihitung terpisah untuk tool yang berbeda", () => {
    expect(check(turn(wrong("search_products")), turn(wrong("update_plan")), turn(wrong("check_shipping_rates")))).toBeNull();
  });
});
