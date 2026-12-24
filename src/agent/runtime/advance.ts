import { setTimeout as sleep } from "node:timers/promises";
import { claimMessages } from "../../domain/conversations/queue.ts";
import { logError } from "../../lib/logger.ts";
import { LlmUnavailableError } from "../llm/chain.ts";
import type { LlmClient, LlmRequest, LlmTurn, ToolCall } from "../llm/client.ts";
import { followUpPrompt, NO_REPLY_PROMPT } from "../prompts/context.ts";
import { systemPrompt } from "../prompts/system.ts";
import type { HandoverResult } from "../tools/handover-to-human.ts";
import { findTool, toolSpecs } from "../tools/registry.ts";
import type { MessageResult } from "../tools/send-customer-message.ts";
import { overBudget } from "./budget.ts";
import { handleOpenCalls, isWrite } from "./calls.ts";
import { finish, type Ending } from "./finish.ts";
import { appendStep, historyOf, modelSteps, openCalls, resultOf, sinceQuestion, type RunRef, type Step } from "./history.ts";
import { acquireLock, extendLock, LockLostError, releaseLock, write, type RunLock } from "./locks.ts";
import { loadState, type RunState } from "./state.ts";

export const BUSY_WAIT_SECONDS = 30;
const MAX_RETRIES = 2;
const NO_SUMMARY = "Tautan bayarnya sudah sampai ke pelanggan, tetapi ringkasannya tidak sempat ditulis. Baca percakapannya.";

export type Worker = { llm: LlmClient; deadline: number; busyWaitMs?: number };

// Mengerjakan satu run sampai selesai, menunggu restu, atau waktunya habis. Boleh dipanggil kapan saja, berkali-kali,
// oleh siapa saja: semua keadaan ada di basis data, dan hanya satu pemanggil yang mendapat kuncinya.
export async function advance(ref: RunRef, worker: Worker) {
  const lock = await acquireLock(ref);
  if (!lock) return;
  try {
    let mayStop = false;
    while (!mayStop && Date.now() < worker.deadline) mayStop = await takeStep(lock, worker);
  } catch (error) {
    if (error instanceof LockLostError) return;
    logError("run gagal", ref, error);
    await finish(lock, { status: "failed", note: reasonFor(error) });
  } finally {
    await releaseLock(lock);
  }
}

function reasonFor(error: unknown): string {
  if (!(error instanceof LlmUnavailableError)) return "ada gangguan di sistem";
  return error.reason === "out_of_quota" ? "jatah AI hari ini sudah habis" : "model AI sedang tidak tersedia";
}

// Satu putaran mengerjakan satu hal, lalu keadaan dibaca ulang dari basis data. Karena itu run yang terhenti
// di titik mana pun bisa dilanjutkan dari sini juga. true berarti run sudah ditutup atau menunggu restu.
async function takeStep(lock: RunLock, worker: Worker): Promise<boolean> {
  const state = await loadState(lock);
  const { steps, unread, stopReason } = state;
  if (stopReason) return finish(lock, handedOver(steps) ?? { status: "cancelled", note: stopReason });

  // 1. Selesaikan dulu semua panggilan tool, termasuk yang tertinggal saat proses sebelumnya mati.
  if (openCalls(steps).length > 0) return handleOpenCalls(lock, state);

  // 2. Pesan yang datang selagi agen bekerja menjadi giliran baru sebelum model dipanggil lagi.
  if (unread.length > 0) {
    await write(lock, async (tx) => {
      await claimMessages(tx, lock.runId, unread);
      await appendStep(tx, lock, { type: "user_message", payload: followUpPrompt(unread) });
    });
    return false;
  }

  // 3. Giliran model tanpa panggilan tool berarti pekerjaannya selesai. Agen yang lupa membalas pelanggan diingatkan
  //    satu kali untuk tiap pertanyaan dan tiap keputusan pemilik; kalau tetap tidak membalas, itu keputusannya.
  const last = steps.at(-1);
  if (last?.type === "model") {
    if (sinceNews(state).some((step) => isReply(step) || step.type === "system")) {
      return finish(lock, { status: "completed", note: last.payload.text });
    }
    await write(lock, (tx) => appendStep(tx, lock, { type: "system", payload: NO_REPLY_PROMPT }));
    return false;
  }

  // 4. Batas pengaman, lalu satu giliran model. Pelanggan yang sudah memegang tautan bayarnya tidak perlu tahu bahwa
  //    ringkasan untuk pemiliknya gagal ditulis, jadi kegagalan sesudah itu tidak dihitung sebagai run yang gagal.
  const isBilled = isBillSent(steps);
  const withoutSummary = { status: "completed", note: NO_SUMMARY } as const;
  const reason = overBudget(steps);
  if (reason) return finish(lock, isBilled ? withoutSummary : { status: "failed", note: reason });

  const startedAt = Date.now();
  const request = { instructions: systemPrompt(state), messages: historyOf(steps), tools: toolSpecs(state.run.scope) };
  let turn: LlmTurn;
  try {
    turn = await askModel(lock, worker, request, isBilled ? 0 : MAX_RETRIES);
  } catch (error) {
    if (isBilled && error instanceof LlmUnavailableError) return finish(lock, withoutSummary);
    throw error;
  }
  const { raw, ...payload } = turn;
  await write(lock, (tx) => appendStep(tx, lock, { type: "model", payload, providerRaw: raw, durationMs: Date.now() - startedAt }));
  return false;
}

// Batas laju dihitung per menit, jadi model yang penuh biasanya terbuka lagi sebentar kemudian. Agen menunggu dulu
// selama waktunya cukup, dan kuncinya diperpanjang supaya run ini tidak disangka ditinggal. Jawaban yang rusak
// langsung dicoba lagi, karena menunggu tidak menolong.
async function askModel(lock: RunLock, worker: Worker, request: LlmRequest, maxRetries: number): Promise<LlmTurn> {
  const { llm, deadline, busyWaitMs = BUSY_WAIT_SECONDS * 1_000 } = worker;
  for (let retries = 0; ; retries += 1) {
    try {
      return await llm.generate(request);
    } catch (error) {
      const reason = error instanceof LlmUnavailableError ? error.reason : null;
      const waitMs = reason === "busy" ? busyWaitMs : 0;
      const isWorthRetrying = reason === "busy" || reason === "bad_answer";
      if (!isWorthRetrying || retries === maxRetries || Date.now() + waitMs >= deadline) throw error;
      await extendLock(lock);
      await sleep(waitMs);
      await extendLock(lock);
    }
  }
}

// Agen yang menyerahkan percakapannya sudah selesai, bukan dihentikan. Kalimatnya untuk pemilik yang meneruskan.
function handedOver(steps: Step[]): Ending | null {
  const step = steps.findLast((one) => one.type === "tool_result" && one.toolName === "handover_to_human" && one.payload.ok);
  if (step?.type !== "tool_result" || !step.payload.ok) return null;
  return { status: "completed", note: `Percakapan ini diserahkan ke kamu. ${(step.payload.data as HandoverResult).reason}` };
}

// Langkah sejak kabar terakhir yang perlu disampaikan: pertanyaan pelanggan, atau aksi yang diputuskan pemilik.
// Balasan "kucek dulu ya" yang dikirim sebelum pemilik memutuskan tidak menjawab apa-apa.
function sinceNews({ steps, approvals }: RunState): Step[] {
  const decided = steps.findLastIndex((step) => step.type === "tool_result" && approvals.some(({ callId }) => callId === step.callId));
  return steps.slice(Math.max(decided, steps.length - sinceQuestion(steps).length));
}

const isReply = (step: Step) => step.type === "tool_result" && step.toolName === "send_customer_message" && step.payload.ok;

// Tautan bayar sudah sampai, dan sesudah itu agen paling jauh hanya memperbarui rencananya. Balasan tanpa tautan tidak
// dihitung, begitu juga bila di giliran yang sama agen masih mencari sesuatu: isinya bisa jadi "soal itu kucek dulu ya".
function isBillSent(steps: Step[]): boolean {
  const isPlan = ({ name }: ToolCall) => findTool(name)?.risk === "meta";
  const turns = modelSteps(sinceQuestion(steps)).map(({ payload }) => payload.toolCalls.filter((call) => !isPlan(call)));
  const calls = turns.findLast((turn) => turn.length > 0) ?? [];
  const last = calls.at(-1);
  if (last?.name !== "send_customer_message" || !calls.every(isWrite)) return false;
  const result = resultOf(steps, last)?.payload;
  return result?.ok === true && (result.data as MessageResult).payment_link_attached;
}
