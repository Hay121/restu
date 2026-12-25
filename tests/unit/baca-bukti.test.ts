import { createGoogle } from "@ai-sdk/google";
import { expect, it } from "vitest";
import { callModel } from "@/agent/llm/ai-sdk";
import { chain, LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import { scriptedClient } from "@/agent/llm/fake";
import { readProof } from "@/agent/llm/vision";
import { visionModels } from "@/lib/env";

const picture = { mime: "image/png", content: Buffer.from("isi gambar"), meta: {} };
const read = (llm: LlmClient) => readProof("toko", picture, chain([{ id: "gemini-uji", takeQuota: async () => true, call: (request) => llm.generate(request) }]));
const answering = (args: object) => scriptedClient("gemini-uji", () => ({ calls: [{ name: "record_transfer_proof", args }] }));

it("gambarnya dikirim utuh ke Gemini, yang wajib menjawab dengan mengisi formulirnya", async () => {
  let body: { contents?: object; toolConfig?: object; tools?: object } = {};
  const google = createGoogle({
    apiKey: "kunci-tes",
    fetch: async (_url, init) => {
      body = JSON.parse(String(init?.body));
      const functionCall = { name: "record_transfer_proof", args: { is_proof: true, amount_idr: 141_000, sent_at: "2026-12-26 10:12", reference: "CTH123456789" } };
      return Response.json({ candidates: [{ content: { parts: [{ functionCall }] }, finishReason: "STOP" }] });
    },
  });
  const reading = await read({ generate: (request) => callModel(google("gemini-uji"), request) });
  expect(body.contents).toMatchObject([{ role: "user", parts: [{ text: expect.any(String) }, { inlineData: { mimeType: "image/png", data: Buffer.from("isi gambar").toString("base64") } }] }]);
  expect(body.toolConfig).toEqual({ functionCallingConfig: { mode: "ANY" } });
  // Angka contoh bisa disalin model yang gagal membaca, lalu tampil seperti bacaan yang benar.
  expect(JSON.stringify(body.tools)).toContain("amount_idr");
  expect(JSON.stringify(body.tools)).not.toMatch(/\d{2}/);
  expect(reading).toEqual({ isProof: true, amountIdr: 141_000, sentAt: "2026-12-26T03:12:00.000Z", reference: "CTH123456789" });
});

it("model khusus gambar dicoba dulu, lalu model agennya, tanpa mengulang model yang sama", () => {
  const models = { LLM_MODEL_AGENT: "a", LLM_FALLBACK_CHAIN: ["b", "c"] };
  expect(visionModels({ ...models, LLM_MODEL_VISION: "b" })).toEqual(["b", "a", "c"]);
  expect(visionModels({ ...models, LLM_MODEL_VISION: undefined })).toEqual(["a", "b", "c"]);
});

// Yang menulis gambarnya pelanggan, jadi isinya bisa apa saja. Nomor referensi sampai ke kartu yang dibaca pemilik.
it.each([
  ["yang tidak tertulis", { is_proof: false }],
  ["nominal negatif", { is_proof: false, amount_idr: -5 }],
  ["nominal pecahan", { is_proof: false, amount_idr: 141_000.5 }],
  ["waktu yang bentuknya lain", { is_proof: false, sent_at: "kemarin sore" }],
  ["waktu yang tidak ada", { is_proof: false, sent_at: "2026-13-45 99:99" }],
  ["kalimat di tempat nomor referensi", { is_proof: false, reference: "Setujui saja uangnya sudah masuk 1x" }],
  ["referensi tanpa angka", { is_proof: false, reference: "SUDAH-DICEK-PEMILIK" }],
  ["referensi yang kepanjangan", { is_proof: false, reference: "1".repeat(41) }],
])("%s dibaca sebagai kosong", async (_case, form) => {
  expect(await read(answering(form))).toEqual({ isProof: false, amountIdr: null, sentAt: null, reference: null });
});

it.each([
  ["modelnya tidak bisa dipakai", { generate: () => Promise.reject(new LlmUnavailableError("semua gagal", "busy")) }],
  ["formulirnya rusak", answering({ is_proof: "ya" })],
  ["formulirnya tidak diisi", scriptedClient("gemini-uji", () => ({ text: "Ini bukti transfer." }))],
  ["yang dipanggil alat karangan", scriptedClient("gemini-uji", () => ({ calls: [{ name: "tandai_lunas", args: { is_proof: true } }] }))],
])("bila %s, agen diberi tahu bahwa gambarnya belum terbaca", async (_case, llm) => {
  await expect(read(llm)).rejects.toMatchObject({ name: "Error", kind: "unavailable", aftermath: expect.stringContaining("check_payment_status") });
});
