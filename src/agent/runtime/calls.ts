import { z } from "zod";
import { withTenant } from "../../db/tenant.ts";
import { BusinessError } from "../../domain/errors.ts";
import { logError } from "../../lib/logger.ts";
import type { ToolCall } from "../llm/client.ts";
import { decide } from "../policy/engine.ts";
import { findTool } from "../tools/registry.ts";
import type { ToolResult } from "../tools/tool.ts";
import { appendStep, modelSteps, openCalls, resultOf } from "./history.ts";
import { LockLostError, write, type RunLock } from "./locks.ts";
import { contextOf, situationOf, type RunState } from "./state.ts";

export const isWrite = (call: ToolCall) => !["read", "meta"].includes(findTool(call.name)?.risk ?? "read");

// Tool baca dikerjakan bersamaan. Tool tulis satu per putaran, supaya yang berikutnya melihat hasil yang sebelumnya.
export async function handleOpenCalls(lock: RunLock, state: RunState) {
  const open = openCalls(state.steps);
  const reads = open.filter((call) => !isWrite(call));
  await Promise.all((reads.length > 0 ? reads : open.slice(0, 1)).map((call) => handleCall(lock, state, call)));
}

// Satu panggilan: periksa argumen, baca fakta, tanya mesin kebijakan, baru kerjakan. Urutannya ada di sini,
// bukan di tiap tool, jadi tidak ada tool yang bisa lupa bertanya ke mesin kebijakan.
async function handleCall(lock: RunLock, state: RunState, call: ToolCall) {
  const startedAt = Date.now();
  const ref = { callId: call.id, toolName: call.name };
  const resultStep = (payload: ToolResult) =>
    ({ type: "tool_result", ...ref, payload, durationMs: Date.now() - startedAt }) as const;
  const fail = async (code: string, message: string, retryable = false) => {
    await write(lock, (tx) => appendStep(tx, lock, resultStep({ ok: false, error: { code, message, retryable } })));
  };

  const tool = findTool(call.name);
  if (!tool) return fail("UNKNOWN_TOOL", `Tool ${call.name} tidak ada.`);
  if (isWrite(call) && earlierWriteFailed(state, call)) {
    return fail("SKIPPED", "Tidak dikerjakan karena langkah sebelumnya di giliran ini tidak berhasil. Periksa hasilnya dulu.");
  }
  const parsed = tool.input.safeParse(call.args);
  if (!parsed.success) return fail("INVALID_ARGS", z.prettifyError(parsed.error), true);

  try {
    const ctx = contextOf(state);
    const input = parsed.data;
    const { load, rule, callOut } = tool;
    const facts = load ? await withTenant(lock.tenantId, (tx) => load(tx, input, ctx)) : null;
    const decision = decide(tool, situationOf(state), () => rule?.({ input, facts, ctx }) ?? { kind: "ALLOW", ruleId: "BAWAAN" });
    // Dicatat sebelum dikerjakan. Bila proses mati saat memanggil layanan luar, Jejak tetap menunjukkan niatnya.
    await write(lock, (tx) => appendStep(tx, lock, { type: "policy", ...ref, payload: decision }));
    if (decision.kind === "DENY") return fail("POLICY_DENIED", decision.reason);
    if (decision.kind === "REQUIRE_APPROVAL") return fail("NEEDS_OWNER", needsOwnerMessage(decision.reason));

    const external = callOut ? await callOut({ input, facts, ctx }) : null;
    // Perubahan data dan hasilnya satu transaksi: keduanya tersimpan, atau tidak satu pun.
    await write(lock, async (tx) => {
      const data = await tool.run(tx, { input, facts, external, ctx });
      const isFirst = await appendStep(tx, lock, resultStep({ ok: true, data }));
      if (!isFirst) throw new Error("Panggilan ini sudah pernah selesai.");
    });
  } catch (error) {
    if (error instanceof LockLostError) throw error;
    if (error instanceof BusinessError) return fail(error.code, error.message);
    logError("tool gagal", { tenantId: lock.tenantId, runId: lock.runId, tool: call.name }, error);
    return fail("TOOL_ERROR", "Ada gangguan saat menjalankan tool ini. Boleh dicoba sekali lagi.", true);
  }
}

// Belum ada gerbang restu di M1. Aksinya tidak dikerjakan, dan M2 mengganti cabang ini dengan Kartu Restu.
const needsOwnerMessage = (reason: string) =>
  `${reason} Aksi ini butuh keputusan pemilik dan belum dikerjakan. Jangan diulang. ` +
  "Beri tahu pelanggan bahwa permintaannya perlu diputuskan pemilik toko.";

// Satu giliran bisa berisi beberapa aksi tulis. Yang menyusul kegagalan tidak dikerjakan, supaya agen tidak mengirim
// "pesanannya sudah kucatat" sesudah pesanannya gagal disimpan.
function earlierWriteFailed({ steps }: RunState, call: ToolCall): boolean {
  const turn = modelSteps(steps).at(-1)?.payload.toolCalls ?? [];
  const earlier = turn.slice(0, turn.findIndex(({ id }) => id === call.id)).filter(isWrite);
  return earlier.some((other) => resultOf(steps, other)?.payload.ok === false);
}
