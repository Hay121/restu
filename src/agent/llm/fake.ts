import type { LanguageModel } from "ai";
import { callModel } from "./ai-sdk.ts";
import type { LlmClient, LlmRequest } from "./client.ts";

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
export type ScriptedTurn = { text?: string; calls?: { name: string; args: unknown }[] };

const NO_USAGE = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

// Pengganti model: tanpa jaringan dan tanpa kuota. Jawabannya tetap lewat ai-sdk.ts, jadi riwayat yang salah
// bentuk ditolak AI SDK persis seperti saat memakai model sungguhan.
export function scriptedClient(modelId: string, nextTurn: (request: LlmRequest) => ScriptedTurn | Promise<ScriptedTurn>): LlmClient {
  return {
    async generate(request) {
      const turn = await nextTurn(request);
      const turnNumber = request.messages.filter((message) => message.role === "model").length + 1;
      return callModel(modelSaying(modelId, turn, turnNumber), request);
    },
  };
}

function modelSaying(modelId: string, { text, calls = [] }: ScriptedTurn, turnNumber: number): Model {
  return {
    specificationVersion: "v4",
    provider: "restu",
    modelId,
    supportedUrls: {},
    async doGenerate() {
      return {
        content: [
          ...(text ? [{ type: "text" as const, text }] : []),
          ...calls.map(({ name, args }, index) => ({
            type: "tool-call" as const,
            toolCallId: `${modelId}-${turnNumber}-${index + 1}`,
            toolName: name,
            input: JSON.stringify(args),
          })),
        ],
        finishReason: { unified: calls.length > 0 ? "tool-calls" : "stop", raw: undefined },
        usage: NO_USAGE,
        warnings: [],
      };
    },
    async doStream() {
      throw new Error("Agen tidak memakai streaming.");
    },
  };
}
