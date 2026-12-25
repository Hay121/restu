import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useOwnerAct } from "@/ui/console/use-owner-act";
import { useDraft } from "@/ui/use-draft";

// Layarnya tidak pernah selesai dimuat ulang, seperti saat penyegarannya gagal.
vi.mock("@/ui/console/use-refresh", () => ({ useRefresh: () => () => new Promise<void>(() => {}) }));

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
