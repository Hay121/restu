import { beforeEach, describe, expect, it, vi } from "vitest";
import { once } from "@/agent/runtime/once";
import { idempotencyKeys } from "@/db/schema";
import { ProviderError } from "@/integrations/errors";
import { freshStore } from "./agent-helpers";

// Permintaan ke layanan luar yang tidak boleh terkirim dua kali.
const { inStore, storeId } = freshStore();
const KEY = "refund:uji";
const sent = { refundRef: "rfd-1" };
let send = vi.fn(async () => sent);
beforeEach(() => void (send = vi.fn(async () => sent)));

const ask = (key = KEY) => once(storeId(), key, send);
const keys = () => inStore((tx) => tx.select({ key: idempotencyKeys.key, result: idempotencyKeys.result }).from(idempotencyKeys));

describe("satu kunci, satu permintaan", () => {
  it("yang diulang mendapat jawaban yang sama tanpa dikirim lagi", async () => {
    expect(await ask()).toEqual(sent);
    expect(await ask()).toEqual(sent);
    expect(send).toHaveBeenCalledTimes(1);
    await ask("refund:lain");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("dua yang datang bersamaan: hanya satu yang dikirim", async () => {
    let finish = () => {};
    send.mockImplementation(() => new Promise((resolve) => (finish = () => resolve(sent))));
    const first = ask();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await expect(ask()).rejects.toMatchObject({ kind: "uncertain" });
    finish();
    expect(await first).toEqual(sent);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each(["rejected", "unavailable"] as const)("yang pasti belum dikerjakan (%s) boleh dikirim lagi", async (kind) => {
    send.mockRejectedValueOnce(new ProviderError("xendit", kind, "X"));
    await expect(ask()).rejects.toMatchObject({ kind });
    expect(await keys()).toEqual([]);
    expect(await ask()).toEqual(sent);
  });

  it.each([
    ["jawabannya hilang di jalan", new ProviderError("xendit", "uncertain", "TIMEOUT")],
    ["pekerjanya mati di tengah jalan", new Error("mati")],
  ])("yang tidak pasti (%s) tidak pernah dikirim lagi", async (_case, error) => {
    send.mockRejectedValueOnce(error);
    await expect(ask()).rejects.toBe(error);
    await expect(ask()).rejects.toMatchObject({ kind: "uncertain" });
    expect(send).toHaveBeenCalledTimes(1);
    expect(await keys()).toEqual([{ key: KEY, result: null }]);
  });
});
