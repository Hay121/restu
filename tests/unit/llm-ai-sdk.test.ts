import { createGoogle } from "@ai-sdk/google";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { callModel } from "@/agent/llm/ai-sdk";
import type { LlmRequest } from "@/agent/llm/client";

const usage = {
  inputTokens: { total: 120, noCache: 120, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 30, text: 20, reasoning: 10 },
};
const signature = { google: { thoughtSignature: "tanda-tangan" } };

function modelAnswering(content: Record<string, unknown>[], { modelId = "gemini-uji", finishReason = "stop" } = {}) {
  return new MockLanguageModelV4({
    modelId,
    doGenerate: async () =>
      ({ content, finishReason: { unified: finishReason, raw: undefined }, usage, warnings: [] }) as never,
  });
}

const request: LlmRequest = {
  instructions: "Kamu adalah Restu.",
  messages: [{ role: "user", text: "Halo" }],
  tools: [
    {
      name: "search_products",
      description: "Cari produk",
      inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
  ],
};

const promptOf = (model: MockLanguageModelV4) => JSON.parse(JSON.stringify(model.doGenerateCalls[0]?.prompt));

// Isi percakapan persis seperti yang dikirim ke Gemini.
async function contentsSentTo(modelId: string, history: LlmRequest) {
  let body: { contents: { role: string; parts: unknown[] }[] } = { contents: [] };
  const google = createGoogle({
    apiKey: "kunci-tes",
    fetch: async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return Response.json({ candidates: [{ content: { parts: [{ text: "Selesai." }] }, finishReason: "STOP" }] });
    },
  });
  await callModel(google(modelId), history);
  return body.contents;
}

describe("satu giliran model", () => {
  it("mengembalikan panggilan tool tanpa menjalankannya", async () => {
    const model = modelAnswering([
      { type: "text", text: "Aku cari dulu." },
      { type: "tool-call", toolCallId: "c1", toolName: "search_products", input: '{"query":"halimun"}' },
    ]);
    const turn = await callModel(model, request);

    expect(turn).toMatchObject({
      text: "Aku cari dulu.",
      toolCalls: [{ id: "c1", name: "search_products", args: { query: "halimun" } }],
      usage: { inputTokens: 120, outputTokens: 30 },
      model: "gemini-uji",
    });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  // Pemeriksaan argumen adalah tugas Zod di sisi kita, supaya pesannya sama untuk semua model.
  it.each([
    ["argumen yang tidak cocok skema", "search_products", '{"query":5}', { query: 5 }],
    ["argumen yang bukan JSON", "search_products", "{rusak", "{rusak"],
    ["tool yang tidak ada", "hapus_toko", "{}", {}],
  ])("meneruskan %s apa adanya", async (_case, toolName, input, args) => {
    const turn = await callModel(modelAnswering([{ type: "tool-call", toolCallId: "c1", toolName, input }]), request);
    expect(turn.toolCalls).toEqual([{ id: "c1", name: toolName, args }]);
  });
});

describe("riwayat yang dikirim ulang", () => {
  const answer = [
    {
      type: "tool-call",
      toolCallId: "c1",
      toolName: "search_products",
      input: '{"query":"halimun"}',
      providerMetadata: signature,
    },
  ];
  const historyAfter = async (first: MockLanguageModelV4): Promise<LlmRequest> => {
    const turn = await callModel(first, request);
    // Lewat JSON, karena riwayat disimpan sebagai jsonb di antara dua giliran.
    const stored = JSON.parse(JSON.stringify(turn));
    return {
      ...request,
      messages: [
        ...request.messages,
        { role: "model", ...stored },
        { role: "tool", results: [{ callId: "c1", toolName: "search_products", output: { ok: true, data: [] } }] },
      ],
    };
  };

  it("menyertakan pesan asli beserta tanda tangannya untuk model yang sama", async () => {
    const next = modelAnswering([{ type: "text", text: "Selesai." }]);
    await callModel(next, await historyAfter(modelAnswering(answer)));

    const [, , assistant, toolMessage] = promptOf(next);
    expect(assistant.content[0]).toMatchObject({ type: "tool-call", toolCallId: "c1", providerOptions: signature });
    expect(toolMessage.content[0]).toMatchObject({
      type: "tool-result",
      toolCallId: "c1",
      output: { type: "json", value: { ok: true, data: [] } },
    });
  });

  it("membuang tanda tangan milik model lain", async () => {
    const backup = modelAnswering([{ type: "text", text: "Selesai." }], { modelId: "gemini-cadangan" });
    await callModel(backup, await historyAfter(modelAnswering(answer)));

    const [, , assistant] = promptOf(backup);
    expect(assistant.content).toEqual([
      { type: "tool-call", toolCallId: "c1", toolName: "search_products", input: { query: "halimun" } },
    ]);
  });

  // Gemini menolak panggilan tool lama yang tanda tangannya kosong. AI SDK mengisinya dengan penanda resmi dari Google.
  it.each(["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-helium"])("bisa diteruskan %s walau dimulai model lain", async (modelId) => {
    const contents = await contentsSentTo(modelId, await historyAfter(modelAnswering(answer)));
    expect(contents[1]?.parts).toEqual([
      { functionCall: { id: "c1", name: "search_products", args: { query: "halimun" } }, thoughtSignature: "skip_thought_signature_validator" },
    ]);
  });

  // Gemini mewajibkan giliran pengguna dan model bergantian, dan hasil tool dihitung sebagai giliran pengguna.
  it("tetap bergantian saat pelanggan menulis lagi selagi agen bekerja", async () => {
    const history = await historyAfter(modelAnswering(answer));
    const followUps = ["Tambah satu lagi ya", "Eh, dua"].map((text) => ({ role: "user" as const, text }));
    const summary = { role: "model" as const, text: "Sudah.", toolCalls: [], model: "gemini-3.8-flash", raw: null };
    const messages = [...history.messages, ...followUps, summary, { role: "user" as const, text: "Satu lagi" }];
    const contents = await contentsSentTo("gemini-3.8-flash", { ...history, messages });

    expect(contents.map(({ role }) => role)).toEqual(["user", "model", "user", "model", "user", "model", "user", "model", "user"]);
    expect([contents[4], contents[6]].map((content) => content?.parts)).toEqual([[{ text: "Tambah satu lagi ya" }], [{ text: "Eh, dua" }]]);
  });
});

// Teks tanpa panggilan tool berarti agen selesai. Jadi teks yang belum selesai tidak boleh diterima.
it.each([
  ["kosong", [], "stop"],
  ["terpotong", [{ type: "text", text: "Aku cari du" }], "length"],
  ["memuat panggilan tool yang rusak", [{ type: "text", text: "Aku cari dulu." }], "error"],
  ["ditahan penyaring Google", [{ type: "text", text: "Maaf" }], "content-filter"],
])("menolak jawaban yang %s, supaya model cadangan dicoba", async (_case, content, finishReason) => {
  await expect(callModel(modelAnswering(content, { finishReason }), request)).rejects.toThrow(finishReason);
});

it("tidak mencoba ulang sendiri, karena setiap percobaan memakai jatah harian", async () => {
  // Jenis galat yang biasanya diulang sendiri oleh AI SDK.
  const error = new APICallError({ message: "penuh", url: "", requestBodyValues: {}, statusCode: 503 });
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      throw error;
    },
  });
  await expect(callModel(model, request)).rejects.toBe(error);
  expect(model.doGenerateCalls).toHaveLength(1);
});
