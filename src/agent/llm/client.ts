export type ToolCall = { id: string; name: string; args: unknown };

export type LlmMessage =
  | { role: "user"; text: string; picture?: { mime: string; content: Buffer } }
  // raw adalah pesan asli dari penyedia. Hanya model yang membuatnya boleh menerimanya kembali.
  | { role: "model"; text: string; toolCalls: ToolCall[]; model: string; raw: unknown }
  | { role: "tool"; results: { callId: string; toolName: string; output: unknown }[] };

export type ToolSpec = { name: string; description: string; inputSchema: Record<string, unknown> };

// mustCallTool: modelnya tidak boleh menjawab dengan kalimat, misalnya saat mengisi formulir.
export type LlmRequest = { instructions: string; messages: LlmMessage[]; tools: ToolSpec[]; mustCallTool?: true };

export type LlmTurn = {
  text: string;
  toolCalls: ToolCall[];
  usage: { inputTokens: number; outputTokens: number };
  model: string;
  raw: unknown;
};

// Satu panggilan sama dengan satu giliran model. Putarannya milik advance(), bukan milik SDK.
export interface LlmClient {
  generate(request: LlmRequest): Promise<LlmTurn>;
}
