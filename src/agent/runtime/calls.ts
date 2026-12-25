import { z } from "zod";
import { withTenant } from "../../db/tenant.ts";
import { BusinessError } from "../../domain/errors.ts";
import { pauseStore } from "../../domain/store/pause.ts";
import { ProviderError, type FailureKind } from "../../integrations/errors.ts";
import { logError } from "../../lib/logger.ts";
import { withdrawApprovals } from "../approvals/decide.ts";
import { requestApproval } from "../approvals/request.ts";
import { canonical, isQuestion, isSealed, type Approval } from "../approvals/seal.ts";
import type { ToolCall } from "../llm/client.ts";
import { isBlown } from "../policy/breaker.ts";
import { decide, isInScope } from "../policy/engine.ts";
import { findTool } from "../tools/registry.ts";
import type { RunContext, Tool, ToolCard, ToolResult } from "../tools/tool.ts";
import { fingerprint } from "./budget.ts";
import { appendStep, modelSteps, openCalls, resultOf } from "./history.ts";
import { LockLostError, write, type RunLock } from "./locks.ts";
import { isWrite } from "./questions.ts";
import { contextOf, situationOf, type RunState } from "./state.ts";

const PROVIDER_PROBLEM: Record<FailureKind, { code: string; message: string; retryable: boolean }> = {
  unavailable: { code: "PROVIDER_UNAVAILABLE", message: "Layanannya sedang tidak bisa dihubungi, jadi belum ada yang dikerjakan. Boleh dicoba sekali lagi. Kalau masih gagal, jelaskan ke pelanggan dan tanya pemilik dengan ask_owner.", retryable: true },
  rejected: { code: "PROVIDER_REJECTED", message: "Layanannya menolak permintaan ini, jadi belum ada yang dikerjakan. Jangan diulang; tanya pemilik dengan ask_owner.", retryable: false },
  uncertain: { code: "PROVIDER_UNCERTAIN", message: "Belum pasti apakah permintaan ini sudah dikerjakan, karena jawabannya tidak sampai. Jangan diulang; beri tahu pemilik dengan ask_owner.", retryable: false },
};
const EDITED = "Pemilik mengubah isinya sebelum menyetujui. Yang berlaku hasil ini, bukan yang kamu minta.";

// Tool baca dikerjakan bersamaan. Tool tulis satu per putaran, supaya yang berikutnya melihat hasil yang sebelumnya.
// true berarti run ini sekarang menunggu restu, jadi pekerjanya berhenti dulu.
export async function handleOpenCalls(lock: RunLock, state: RunState): Promise<boolean> {
  const open = openCalls(state.steps);
  const reads = open.filter((call) => !isWrite(call));
  const waits = await Promise.all((reads.length > 0 ? reads : open.slice(0, 1)).map((call) => handleCall(lock, state, call)));
  return waits.includes(true);
}

// Satu panggilan: periksa argumen, baca fakta, tanya mesin kebijakan, baru kerjakan. Urutannya ada di sini, bukan di
// tiap tool, jadi tidak ada tool yang bisa lupa bertanya. Panggilan yang sudah diputuskan pemilik lewat jalan yang
// sama: aturannya diperiksa lagi, karena keadaannya bisa berubah selama pemilik berpikir.
async function handleCall(lock: RunLock, state: RunState, call: ToolCall): Promise<boolean> {
  const startedAt = Date.now();
  const ref = { callId: call.id, toolName: call.name };
  const resultStep = (payload: ToolResult) =>
    ({ type: "tool_result", ...ref, payload, durationMs: Date.now() - startedAt }) as const;
  const fail = async (code: string, message: string, retryable = false) => {
    await write(lock, (tx) => appendStep(tx, lock, resultStep({ ok: false, error: { code, message, retryable } })));
    return false;
  };

  const tool = findTool(call.name);
  if (!tool) return fail("UNKNOWN_TOOL", `Tool ${call.name} tidak ada.`);
  const outdated = isWrite(call) && whyOutdated(state, call);
  if (outdated) return fail("SKIPPED", outdated);

  const approval = state.approvals.find(({ callId }) => callId === call.id);
  const refusal = approval && refusalOf(approval);
  if (refusal) return fail(refusal.code, refusal.message);

  // Sesudah disetujui, yang dikerjakan argumen di kartunya: yang dibaca pemilik, atau yang sudah ia ubah.
  const asked = tool.input.safeParse(approval ? approval.args : call.args);
  if (!asked.success) return fail("INVALID_ARGS", z.prettifyError(asked.error), true);

  try {
    const ctx = contextOf(state, approval?.id ?? null);
    const input = approval?.finalArgs ? (tool.ownerInput ?? tool.input).parse(approval.finalArgs) : asked.data;
    const { rule, card, callOut } = tool;
    // Tool yang tidak tersedia untuk run ini ditolak tanpa membaca apa pun dan tanpa bertanya ke layanan luar.
    const { facts, usage } = isInScope(tool, state.run.scope) ? await gather(tool, input, ctx) : { facts: null, usage: null };
    const situation = situationOf(state, { usage, isApproved: approval !== undefined });
    const decision = decide(tool, situation, () => rule?.({ input, facts, ctx }) ?? { kind: "ALLOW", ruleId: "BAWAAN" });

    if (decision.kind === "REQUIRE_APPROVAL" && !approval) {
      if (!card) throw new Error(`Tool ${tool.name} belum punya Kartu Restu.`);
      const newCard = card({ input, facts, ctx });
      if (wasRejected(state, call, newCard)) return fail("REJECTED_BY_OWNER", "Pemilik sudah menolak permintaan yang sama. Jangan diminta lagi.");
      return await requestApproval(lock, state, { call, decision, card: newCard });
    }
    // Dicatat sebelum dikerjakan. Bila proses mati saat memanggil layanan luar, Jejak tetap menunjukkan niatnya.
    // Sekring yang putus menjeda tokonya di transaksi yang sama, jadi tidak ada celah untuk aksi berikutnya.
    await write(lock, async (tx) => {
      await appendStep(tx, lock, { type: "policy", ...ref, payload: { ...decision, mandateVersion: state.mandateVersion } });
      if (decision.kind === "DENY" && isBlown(decision)) await pauseStore(tx, lock.tenantId, decision.reason);
    });
    if (isBlown(decision)) await withdrawApprovals(lock.tenantId);
    if (decision.kind === "DENY") return fail(approval ? "STALE" : "POLICY_DENIED", decision.reason);
    // Dampaknya dihitung lagi dari permintaan aslinya, karena itu yang tertulis di kartu.
    if (approval && canonical(card?.({ input: asked.data, facts, ctx }).impact) !== canonical(approval.card.impact)) {
      return fail("STALE", "Keadaannya berubah sejak pemilik membaca kartunya, jadi tidak dikerjakan. Periksa lagi, lalu panggil ulang bila masih perlu.");
    }

    const external = callOut ? await callOut({ input, facts, ctx }) : null;
    // Perubahan data dan hasilnya satu transaksi: keduanya tersimpan, atau tidak satu pun.
    await write(lock, async (tx) => {
      const data = await tool.run(tx, { input, facts, external, ctx });
      const isFirst = await appendStep(tx, lock, resultStep({ ok: true, data, ...(approval?.status === "edited_approved" && { note: EDITED }) }));
      if (!isFirst) throw new Error("Panggilan ini sudah pernah selesai.");
    });
    return false;
  } catch (error) {
    if (error instanceof LockLostError) throw error;
    if (error instanceof BusinessError) return fail(approval ? "STALE" : error.code, error.message);
    logError("tool gagal", { tenantId: lock.tenantId, runId: lock.runId, tool: call.name }, error);
    if (error instanceof ProviderError) {
      const { code, message, retryable } = PROVIDER_PROBLEM[error.kind];
      return fail(code, error.aftermath ? `${message} ${error.aftermath}` : message, retryable);
    }
    return fail("TOOL_ERROR", "Ada gangguan saat menjalankan tool ini. Boleh dicoba sekali lagi.", true);
  }
}

// Yang perlu diketahui sebelum memutuskan: isi toko dan pemakaian sekringnya, lalu jawaban layanan luar bila tool-nya perlu.
async function gather(tool: Tool, input: unknown, ctx: RunContext) {
  const { loaded, usage } = await withTenant(ctx.tenantId, async (tx) => {
    const saved = await tool.load?.(tx, input, ctx);
    return { loaded: saved, usage: (await tool.usage?.(tx, { input, facts: saved, ctx })) ?? null };
  });
  return { facts: tool.lookUp ? await tool.lookUp({ input, facts: loaded, ctx }) : loaded, usage };
}

// Hanya kartu yang disetujui dan segelnya utuh yang boleh dikerjakan. Selain itu selalu ada alasan penolakannya.
function refusalOf(approval: Approval): { code: string; message: string } | null {
  if (approval.status === "rejected") {
    const note = approval.decisionNote ? ` Catatannya: ${JSON.stringify(approval.decisionNote)}.` : "";
    const answer = isQuestion(approval) ? "Pemilik tidak menjawab pertanyaan ini." : "Pemilik menolak aksi ini.";
    return { code: "REJECTED_BY_OWNER", message: `${answer}${note} Jangan diulang; tawarkan pilihan lain yang sesuai aturan.` };
  }
  const isApproved = approval.status === "approved" || approval.status === "edited_approved";
  if (isApproved && isSealed(approval)) return null;
  return { code: "NOT_APPROVED", message: "Aksi ini belum disetujui pemilik atau isi kartunya berubah, jadi tidak dikerjakan." };
}

// Model menulis semua aksi di satu giliran sebelum membaca hasil satu pun. Begitu satu di antaranya gagal atau harus
// diputuskan pemilik, yang menyusul disusun ulang oleh model. Tanpa ini agen bisa mengirim "pesanannya sudah kucatat"
// sesudah pesanannya gagal disimpan.
function whyOutdated({ steps, approvals }: RunState, call: ToolCall): string | null {
  const turn = modelSteps(steps).at(-1)?.payload.toolCalls ?? [];
  const earlier = turn.slice(0, turn.findIndex(({ id }) => id === call.id)).filter(isWrite);
  if (earlier.some(({ id }) => approvals.some(({ callId }) => callId === id))) {
    return "Tidak dikerjakan karena ditulis sebelum pemilik memutuskan langkah sebelumnya. Baca dulu keputusannya, lalu panggil lagi bila masih perlu.";
  }
  if (earlier.some((other) => resultOf(steps, other)?.payload.ok === false)) {
    return "Tidak dikerjakan karena langkah sebelumnya di giliran ini tidak berhasil. Periksa hasilnya dulu.";
  }
  return null;
}

// Permintaan yang sama dengan dampak yang sama tidak ditanyakan dua kali di satu run, supaya model yang ngotot tidak
// membanjiri pemilik. Kalau dampaknya sudah lain, misalnya isi pesanannya berubah, itu permintaan baru.
const wasRejected = ({ approvals }: RunState, call: ToolCall, { impact }: ToolCard) =>
  approvals.some(({ status, toolName, args, card }) =>
    status === "rejected" && fingerprint({ name: toolName, args }) === fingerprint(call) && canonical(card.impact) === canonical(impact));
