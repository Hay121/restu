import { APICallError } from "ai";
import { describe, expect, it, vi } from "vitest";
import { BadAnswerError } from "@/agent/llm/ai-sdk";
import { chain, LlmUnavailableError, type ChainModel } from "@/agent/llm/chain";
import type { LlmRequest, LlmTurn } from "@/agent/llm/client";

const request: LlmRequest = { instructions: "", messages: [], tools: [] };
const turnOf = (model: string): LlmTurn => ({
  text: "ok",
  toolCalls: [],
  usage: { inputTokens: 1, outputTokens: 1 },
  model,
  raw: null,
});

const working = (id: string): ChainModel => ({ id, takeQuota: async () => true, call: vi.fn(async () => turnOf(id)) });
const failing = (id: string, error = new Error(`${id} rusak`)): ChainModel => ({
  ...working(id),
  call: vi.fn(async () => {
    throw error;
  }),
});
const refusal = (statusCode?: number, responseBody?: string) =>
  new APICallError({ message: "ditolak", url: "", requestBodyValues: {}, statusCode, responseBody });
const dailyLimit = refusal(429, '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}');
const usedUp = (id: string): ChainModel => ({ ...working(id), takeQuota: async () => false });
// Menunggu selamanya, kecuali dibatalkan lewat sinyalnya.
const silent = (id: string): ChainModel => ({
  ...working(id),
  call: vi.fn(
    (_request: LlmRequest, signal: AbortSignal) =>
      new Promise<LlmTurn>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
  ),
});

describe("rantai model", () => {
  it("hanya memakai model pertama selama ia berhasil", async () => {
    const backup = working("cadangan");
    expect((await chain([working("utama"), backup]).generate(request)).model).toBe("utama");
    expect(backup.call).not.toHaveBeenCalled();
  });

  it("pindah ke model berikutnya saat model pertama gagal", async () => {
    expect((await chain([failing("utama"), working("cadangan")]).generate(request)).model).toBe("cadangan");
  });

  it("tidak memanggil model yang jatahnya habis", async () => {
    const primary = usedUp("utama");
    expect((await chain([primary, working("cadangan")]).generate(request)).model).toBe("cadangan");
    expect(primary.call).not.toHaveBeenCalled();
  });

  it("melaporkan sebab tiap model bila semuanya gagal", async () => {
    const attempt = chain([failing("utama"), usedUp("cadangan")]).generate(request);
    await expect(attempt).rejects.toThrow(LlmUnavailableError);
    await expect(attempt).rejects.toThrow("utama: utama rusak; cadangan: jatah hari ini habis");
  });

  // Jatah yang habis menurut hitungan sendiri bukan gangguan di Google, jadi tidak boleh dicatat sebagai kegagalan AI.
  it.each([
    ["tidak satu pun, karena jatahnya habis", [usedUp("a"), usedUp("b")], false],
    ["satu, lalu gagal", [usedUp("a"), failing("b")], true],
    ["satu, lalu Google sendiri yang bilang jatahnya habis", [failing("a", dailyLimit), usedUp("b")], true],
  ])("menyebut apakah ada model yang sempat dipanggil: %s", async (_case, models, wasCalled) => {
    await expect(chain(models).generate(request)).rejects.toMatchObject({ wasCalled });
  });

  // "busy" membuat agen menunggu dulu, "bad_answer" langsung dicoba lagi, dan dua lainnya mengakhiri run.
  it.each([
    ["semua jatah habis", [usedUp("a"), usedUp("b")], "out_of_quota"],
    ["batas per menit", [usedUp("a"), failing("b", refusal(429))], "busy"],
    ["satu penuh, satu salah ID", [failing("a", refusal(503)), failing("b", refusal(404))], "busy"],
    ["satu salah ID, satu penuh", [failing("a", refusal(404)), failing("b", refusal(503))], "busy"],
    ["terlalu lama menjawab", [silent("a")], "busy"],
    ["kunci ditolak dan ID salah", [failing("a", refusal(403)), failing("b", refusal(404))], "broken"],
    ["jatah harian habis menurut Google", [failing("a", dailyLimit), usedUp("b")], "out_of_quota"],
    ["satu habis seharian, satu penuh", [failing("a", refusal(429)), failing("b", dailyLimit)], "busy"],
    ["jawabannya rusak", [failing("a", new BadAnswerError("error"))], "bad_answer"],
    ["satu rusak, satu penuh", [failing("a", new BadAnswerError("length")), failing("b", refusal(429))], "bad_answer"],
    ["satu salah ID, satu habis", [failing("a", refusal(404)), usedUp("b")], "broken"],
    ["jawabannya ditahan penyaring", [failing("a", new BadAnswerError("content-filter"))], "broken"],
    ["rantai di dalam rantai, jawabannya rusak", [failing("a"), failing("b", new LlmUnavailableError("c: kosong", "bad_answer"))], "bad_answer"],
    ["rantai di dalam rantai, sedang penuh", [failing("a"), failing("b", new LlmUnavailableError("c: penuh", "busy"))], "busy"],
  ])("menyebut sebabnya: %s", async (_case, models, reason) => {
    await expect(chain(models, { attemptMs: 10 }).generate(request)).rejects.toMatchObject({ reason });
  });
});

describe("batas waktu", () => {
  it("meninggalkan model yang diam dan mencoba model berikutnya", async () => {
    const llm = chain([silent("utama"), working("cadangan")], { attemptMs: 20 });
    expect((await llm.generate(request)).model).toBe("cadangan");
  });

  it("berhenti saat waktu untuk seluruh rantai habis, tanpa memakai jatah model berikutnya", async () => {
    const last = working("terakhir");
    const llm = chain([silent("a"), silent("b"), last], { attemptMs: 40, totalMs: 60 });
    await expect(llm.generate(request)).rejects.toThrow(LlmUnavailableError);
    expect(last.call).not.toHaveBeenCalled();
  });
});
