import {
  APICallError,
  generateText,
  jsonSchema,
  tool,
  type AssistantModelMessage,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from "ai";
import type { LlmMessage, LlmRequest, LlmTurn } from "./client.ts";

type Reasoning = Parameters<typeof generateText>[0]["reasoning"];
type Options = { reasoning?: Reasoning; signal?: AbortSignal };

const MAX_OUTPUT_TOKENS = 8_192; // Pagar untuk jawaban yang tidak berhenti. Satu giliran biasanya di bawah 1.000.

// Satu-satunya berkas yang mengenal bentuk pesan AI SDK.
export async function callModel(
  model: Exclude<LanguageModel, string>,
  { instructions, messages, tools, mustCallTool }: LlmRequest,
  { reasoning, signal }: Options = {},
): Promise<LlmTurn> {
  const result = await generateText({
    model,
    instructions,
    messages: toModelMessages(messages, model.modelId),
    tools: toToolSet(tools),
    toolChoice: mustCallTool ? "required" : "auto",
    reasoning,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxRetries: 0, // Setiap percobaan memakai jatah harian. Yang mengatur percobaan berikutnya chain.ts.
    abortSignal: signal,
  });
  const isComplete = result.toolCalls.length > 0 || (result.text !== "" && result.finishReason === "stop");
  if (!isComplete) throw new BadAnswerError(result.finishReason);

  return {
    text: result.text,
    toolCalls: result.toolCalls.map((call) => ({ id: call.toolCallId, name: call.toolName, args: call.input as unknown })),
    usage: { inputTokens: result.usage.inputTokens ?? 0, outputTokens: result.usage.outputTokens ?? 0 },
    model: model.modelId,
    // Untuk panggilan yang tidak sah, SDK menambahkan pesan hasil buatannya sendiri. Hasil tool milik kita, jadi dibuang.
    raw: result.responseMessages.find((message) => message.role === "assistant") ?? null,
  };
}

// Jawabannya kosong, terpotong, ditahan penyaring, atau memuat panggilan tool yang rusak. Teks tanpa panggilan tool
// berarti "selesai", jadi jawaban seperti ini tidak boleh sampai ke advance().
export class BadAnswerError extends Error {
  readonly finishReason: string;
  constructor(finishReason: string) {
    super(`jawabannya tidak utuh (${finishReason})`);
    this.finishReason = finishReason;
  }
}

// Batas per menit dan batas per hari sama-sama dijawab 429. Tanda pembedanya diambil dari gemini-cli milik Google,
// dan belum pernah dicocokkan dengan galat yang asli. Yang tidak dikenali dianggap batas per menit.
const isDailyLimit = (error: unknown) =>
  APICallError.isInstance(error) && error.statusCode === 429 && /PerDay|quota_exceeded/.test(error.responseBody ?? "");

// Google belum melayani permintaannya: kena batas per menit, atau jaringannya putus sebelum ada jawaban.
export const isUnserved = (error: unknown) =>
  APICallError.isInstance(error) && (error.statusCode === undefined || error.statusCode === 429) && !isDailyLimit(error);

// out_of_quota: jatah hari ini habis. broken: mencoba lagi tidak menolong, misalnya kunci ditolak atau ID modelnya salah.
// busy: mungkin menolong bila ditunggu sebentar. bad_answer: mungkin menolong bila langsung dicoba lagi.
export type FailureReason = "out_of_quota" | "broken" | "busy" | "bad_answer";

export function reasonOf(error: unknown): FailureReason {
  if (error instanceof BadAnswerError) return error.finishReason === "content-filter" ? "broken" : "bad_answer";
  if (isDailyLimit(error)) return "out_of_quota";
  const isTemporary = APICallError.isInstance(error) ? error.isRetryable : error instanceof Error && error.name === "TimeoutError";
  return isTemporary ? "busy" : "broken";
}

// Tool dikirim tanpa execute, jadi SDK hanya mengembalikan panggilannya dan tidak pernah menjalankan apa pun.
function toToolSet(tools: LlmRequest["tools"]): ToolSet {
  return Object.fromEntries(
    tools.map(({ name, description, inputSchema }) => [name, tool({ description, inputSchema: jsonSchema(inputSchema) })]),
  );
}

// Gemini mewajibkan giliran pengguna dan model bergantian, dan hasil tool dihitung sebagai giliran pengguna. Giliran
// model ini diselipkan bila pelanggan menulis lagi selagi agen bekerja. gemini-cli milik Google memakai cara yang sama.
const PAUSE: ModelMessage = { role: "assistant", content: "Ada kabar baru, kubaca dulu." };

function toModelMessages(messages: LlmMessage[], modelId: string): ModelMessage[] {
  return messages.flatMap((message, index) => {
    const isSecondInARow = message.role === "user" && index > 0 && messages[index - 1]?.role !== "model";
    return [...(isSecondInARow ? [PAUSE] : []), toModelMessage(message, modelId)];
  });
}

function toModelMessage(message: LlmMessage, modelId: string): ModelMessage {
  switch (message.role) {
    case "user":
      if (!message.picture) return { role: "user", content: message.text };
      return { role: "user", content: [{ type: "text", text: message.text }, { type: "file", mediaType: message.picture.mime, data: message.picture.content }] };
    case "tool":
      return {
        role: "tool",
        content: message.results.map(({ callId, toolName, output }) => ({
          type: "tool-result",
          toolCallId: callId,
          toolName,
          output: { type: "json", value: output as never },
        })),
      };
    case "model":
      if (message.raw && message.model === modelId) return message.raw as AssistantModelMessage;
      return {
        role: "assistant",
        content: [
          ...(message.text ? [{ type: "text" as const, text: message.text }] : []),
          ...message.toolCalls.map(({ id, name, args }) => ({
            type: "tool-call" as const,
            toolCallId: id,
            toolName: name,
            input: typeof args === "object" && args !== null ? args : {},
          })),
        ],
      };
  }
}
