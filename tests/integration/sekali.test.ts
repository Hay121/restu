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

const ask = (key = KEY, resend?: () => Promise<typeof sent>) => once(storeId(), key, send, resend);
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

// Penyedia yang mengenali kuncinya sendiri boleh ditanya lagi, tetapi dengan cara yang tidak memindahkannya ke tempat lain.
describe("yang tidak pasti boleh dikirim ulang dengan cara lain", () => {
  it("jawaban ulangannya disimpan seperti jawaban pertama", async () => {
    const resend = vi.fn(async () => ({ refundRef: "rfd-ulang" }));
    send.mockRejectedValueOnce(new ProviderError("xendit", "uncertain", "TIMEOUT"));
    await expect(ask(KEY, resend)).rejects.toMatchObject({ kind: "uncertain" });
    for (let time = 0; time < 2; time += 1) expect(await ask(KEY, resend)).toEqual({ refundRef: "rfd-ulang" });
    expect([send, resend].map((one) => one.mock.calls.length)).toEqual([1, 1]);
  });

  it("ulangan yang pasti gagal tidak menghapus ingatan bahwa yang pertama belum pasti", async () => {
    const resend = vi.fn(async () => Promise.reject(new ProviderError("xendit", "unavailable", "MATI")));
    send.mockRejectedValueOnce(new ProviderError("xendit", "uncertain", "TIMEOUT"));
    await expect(ask(KEY, resend)).rejects.toMatchObject({ kind: "uncertain" });
    for (let time = 0; time < 2; time += 1) await expect(ask(KEY, resend)).rejects.toMatchObject({ kind: "unavailable" });
    expect([send, resend].map((one) => one.mock.calls.length)).toEqual([1, 2]);
    expect(await keys()).toEqual([{ key: KEY, result: null }]);
  });
});
