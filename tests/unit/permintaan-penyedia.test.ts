import { setTimeout as sleep } from "node:timers/promises";
import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ProviderError } from "@/integrations/errors";
import { callService, type Effect, type Service } from "@/integrations/http";
import { answerWith, networkError, timeout, type Reply } from "./penyedia-tiruan";

vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn(async () => {}) }));

const KEY = "kunci-rahasia";
const service: Service = {
  name: "penyedia",
  baseUrl: "https://api.contoh.test",
  readKey: () => KEY,
  authorization: (key) => `Bearer ${key}`,
  meanings: { KUOTA_HABIS: "unavailable", TIDAK_DIDUKUNG: "rejected" },
};
const read = { method: "GET", path: "/tagihan/1", effect: "read", answer: z.object({ status: z.string() }) } as const;
const send = (effect: Effect, expected?: string[]) => callService(service, { ...read, method: "POST", body: { nama: "Sari" }, effect, expected });
const failure = (kind: string, code: string) => expect.objectContaining({ provider: "penyedia", kind, code });

beforeEach(() => {
  vi.mocked(sleep).mockClear();
});

describe("bentuk permintaan", () => {
  it("membawa kunci dan isi JSON, dan jawabannya tidak boleh dari simpanan", async () => {
    const sent = answerWith([200, { status: "ada", lain: 1 }]);
    const limit = vi.spyOn(AbortSignal, "timeout");
    const fetched = vi.spyOn(globalThis, "fetch");
    expect(await callService(service, { ...read, method: "POST", body: { nama: "Sari" }, headers: { "api-version": "2" } })).toEqual({ status: "ada" });
    expect(sent).toEqual([
      {
        method: "POST",
        url: "https://api.contoh.test/tagihan/1",
        headers: { accept: "application/json", "api-version": "2", authorization: `Bearer ${KEY}`, "content-type": "application/json" },
        body: { nama: "Sari" },
      },
    ]);
    expect(limit).toHaveBeenCalledExactlyOnceWith(10_000);
    expect(fetched.mock.calls[0]?.[1]).toMatchObject({ cache: "no-store", signal: limit.mock.results[0]?.value });
  });

  it("tanpa isi bila memang tidak ada yang dikirim", async () => {
    const sent = answerWith([200, { status: "ada" }]);
    await callService(service, read);
    expect(sent[0]).toMatchObject({ method: "GET", body: undefined, headers: { accept: "application/json", authorization: `Bearer ${KEY}` } });
    expect(sent[0]?.headers).not.toHaveProperty("content-type");
  });

  it("tanpa header kunci bila kuncinya ditaruh di alamat", async () => {
    const sent = answerWith([200, { status: "ada" }]);
    await callService({ ...service, authorization: undefined }, read);
    expect(sent[0]?.headers).toEqual({ accept: "application/json" });
  });

  it("tidak mengirim apa pun bila kuncinya belum diisi", async () => {
    const sent = answerWith();
    await expect(callService({ ...service, readKey: () => undefined }, read)).rejects.toEqual(failure("unavailable", "NO_KEY"));
    expect(sent).toEqual([]);
  });
});

describe("arti kegagalan", () => {
  it.each([
    [400, "rejected"],
    [404, "rejected"],
    [409, "rejected"],
    [422, "rejected"],
    [401, "unavailable"], // Kunci ditolak.
    [403, "unavailable"],
    [402, "unavailable"], // Saldo kurang.
    [429, "unavailable"],
  ])("status %i berarti %s, untuk baca maupun tulis", async (status, kind) => {
    for (const effect of ["read", "repeatable", "once"] as const) {
      answerWith([status, { error_code: "KODE" }], [status, { error_code: "KODE" }], [status, { error_code: "KODE" }]);
      await expect(send(effect)).rejects.toEqual(failure(kind, "KODE"));
    }
  });

  // Yang ditulis bisa saja sudah dikerjakan sebelum jawabannya rusak, jadi tidak boleh dianggap belum.
  const unanswered: [string, Reply, string][] = [
    ["galat 500", [500, { error_code: "SERVER_ERROR" }], "SERVER_ERROR"],
    ["galat 503 tanpa kode", [503, "<html>"], "HTTP_503"],
    ["habis waktu", timeout(), "TIMEOUT"],
    ["sambungan terputus", networkError("UND_ERR_SOCKET"), "UND_ERR_SOCKET"],
    ["galat jaringan tanpa sebab", new TypeError("fetch failed"), "NETWORK"],
    ["berhasil, tetapi isinya bukan JSON", [200, "<html>"], "UNREADABLE_ANSWER"],
    ["berhasil, tetapi isinya tidak dikenal", [201, { hasil: 1 }], "UNREADABLE_ANSWER"],
  ];
  it.each(unanswered)("%s: baca berarti belum dikerjakan, tulis berarti belum pasti", async (_case, reply, code) => {
    for (const [effect, kind] of [["read", "unavailable"], ["repeatable", "uncertain"], ["once", "uncertain"]] as const) {
      answerWith(reply, reply, reply);
      await expect(send(effect)).rejects.toEqual(failure(kind, code));
    }
  });

  it.each(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT"])("%s: tidak pernah tersambung, jadi pasti belum dikerjakan", async (code) => {
    answerWith(networkError(code));
    await expect(send("once")).rejects.toEqual(failure("unavailable", code));
  });

  it("kode tertentu punya arti sendiri, apa pun statusnya", async () => {
    answerWith([422, { error_code: "KUOTA_HABIS" }]);
    await expect(send("once")).rejects.toEqual(failure("unavailable", "KUOTA_HABIS"));
    answerWith([403, { error_code: "TIDAK_DIDUKUNG" }]);
    await expect(send("once")).rejects.toEqual(failure("rejected", "TIDAK_DIDUKUNG"));
  });

  it("success: false dan ok: false tetap kegagalan walau statusnya 200", async () => {
    answerWith([200, { success: false, code: 40002026, status: "ada" }]);
    await expect(send("once")).rejects.toEqual(failure("rejected", "40002026"));
    answerWith([200, { ok: false, error_code: 400, status: "ada" }]);
    await expect(send("once")).rejects.toEqual(failure("rejected", "400"));
    answerWith([200, { success: true, code: 20001007, status: "ada" }]);
    expect(await send("once")).toEqual({ status: "ada" });
  });

  it("kode yang ditunggu pemanggilnya dibaca seperti jawaban biasa", async () => {
    answerWith([409, { code: 40002060, status: "sudah ada" }]);
    expect(await send("once", ["40002060"])).toEqual({ status: "sudah ada" });
    answerWith([409, { code: 40002060 }]);
    await expect(send("once", ["40002060"])).rejects.toEqual(failure("uncertain", "UNREADABLE_ANSWER"));
  });

  it.each([
    ["kalimat", { error_code: "Alamat Jl. Contoh No. 7 salah", message: "Jl. Contoh No. 7" }],
    ["terlalu panjang", { code: "A".repeat(61) }],
    ["bukan teks", { code: { alamat: "Jl. Contoh No. 7" } }],
    ["tidak ada", { message: "Jl. Contoh No. 7" }],
  ])("kode yang %s diganti status HTTP, jadi isi jawaban dan kunci tidak ikut ke galat", async (_case, body) => {
    answerWith([400, body]);
    const error = await send("once").catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ProviderError);
    expect(String(error)).toBe("Error: penyedia rejected: HTTP_400");
    expect(inspect(error, { showHidden: true, depth: 9 })).not.toMatch(/Jl\. Contoh|AAAA|kunci-rahasia|Sari/);
  });
});

describe("mengulang", () => {
  const temporary: [string, Reply][] = [
    ["429", [429, {}]],
    ["500", [500, {}]],
    ["habis waktu", timeout()],
    ["tidak tersambung", networkError("ECONNREFUSED")],
  ];
  it.each(temporary)("%s diulang paling banyak dua kali, dengan jeda yang makin panjang", async (_case, reply) => {
    for (const effect of ["read", "repeatable"] as const) {
      vi.mocked(sleep).mockClear();
      const sent = answerWith(reply, reply, reply, [200, { status: "terlambat" }]);
      await expect(send(effect)).rejects.toBeInstanceOf(ProviderError);
      expect(sent).toHaveLength(3);
      expect(vi.mocked(sleep).mock.calls).toEqual([[300], [1_000]]);
    }
  });

  it("berhenti begitu dijawab, dan yang diulang persis sama", async () => {
    const sent = answerWith(timeout(), [200, { status: "ada" }]);
    expect(await send("repeatable")).toEqual({ status: "ada" });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  // Percobaan pertama bisa saja sudah dikerjakan. Kegagalan sesudahnya tidak membuktikan sebaliknya.
  it.each<[string, Reply]>([
    ["tidak tersambung", networkError("ECONNREFUSED")],
    ["429", [429, {}]],
    ["ditolak", [400, { error_code: "SALDO_KURANG" }]],
  ])("tulis yang tidak terjawab, lalu %s: tetap belum pasti", async (_case, reply) => {
    answerWith(timeout(), reply, reply);
    await expect(send("repeatable")).rejects.toEqual(failure("uncertain", "TIMEOUT"));
  });

  it("baca yang tidak terjawab, lalu ditolak: jawaban terakhirnya yang dipakai", async () => {
    answerWith(timeout(), [404, { error_code: "TIDAK_ADA" }]);
    await expect(send("read")).rejects.toEqual(failure("rejected", "TIDAK_ADA"));
  });

  it("tulis yang tidak terjawab, lalu dijawab dengan kode yang ditunggu: itu jawabannya", async () => {
    answerWith(timeout(), [400, { code: 40002060, status: "sudah ada" }]);
    expect(await send("repeatable", ["40002060"])).toEqual({ status: "sudah ada" });
  });

  it.each(temporary)("tidak pernah dilakukan untuk permintaan yang hanya boleh sekali: %s", async (_case, reply) => {
    const sent = answerWith(reply, [200, { status: "ada" }]);
    await expect(send("once")).rejects.toBeInstanceOf(ProviderError);
    expect(sent).toHaveLength(1);
  });

  it("tidak menolong untuk permintaan yang ditolak", async () => {
    const sent = answerWith([400, {}], [200, { status: "ada" }]);
    await expect(send("read")).rejects.toEqual(failure("rejected", "HTTP_400"));
    expect(sent).toHaveLength(1);
  });
});
