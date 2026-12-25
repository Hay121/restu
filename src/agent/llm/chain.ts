import { reasonOf, type FailureReason } from "./ai-sdk.ts";
import type { LlmClient, LlmRequest, LlmTurn } from "./client.ts";

export type ChainModel = {
  id: string;
  // Mengambil satu permintaan dari jatah hari ini. false berarti jatahnya habis.
  takeQuota: () => Promise<boolean>;
  call: (request: LlmRequest, signal: AbortSignal) => Promise<LlmTurn>;
};

// Batas seluruh rantai. Harus lebih pendek dari umur kunci run (LOCK_SECONDS di runtime/locks.ts).
export const CHAIN_SECONDS = 60;

// Dari yang paling kecil harapannya. Bila semua model gagal, yang dilaporkan sebab dengan harapan terbesar.
const REASONS: FailureReason[] = ["out_of_quota", "broken", "busy", "bad_answer"];

// wasCalled: false bila tidak satu model pun sempat dipanggil, karena jatahnya habis menurut hitungan kita sendiri.
export class LlmUnavailableError extends Error {
  readonly reason: FailureReason;
  readonly wasCalled: boolean;
  constructor(message: string, reason: FailureReason, wasCalled = true) {
    super(message);
    this.reason = reason;
    this.wasCalled = wasCalled;
  }
}

// Apa pun sebab gagalnya (penuh, gangguan, ID model yang sudah dipensiunkan), model berikutnya dicoba sekali.
export function chain(models: ChainModel[], { attemptMs = 20_000, totalMs = CHAIN_SECONDS * 1_000 } = {}): LlmClient {
  return {
    async generate(request) {
      const timeIsUp = AbortSignal.timeout(totalMs);
      const failures: string[] = [];
      let reason: FailureReason = "out_of_quota";
      let wasCalled = false;
      for (const { id, takeQuota, call } of models) {
        if (timeIsUp.aborted) break;
        if (!(await takeQuota())) {
          failures.push(`${id}: jatah hari ini habis`);
          continue;
        }
        wasCalled = true;
        try {
          return await call(request, AbortSignal.any([timeIsUp, AbortSignal.timeout(attemptMs)]));
        } catch (error) {
          failures.push(`${id}: ${error instanceof Error ? error.message : String(error)}`);
          // Rantai boleh berisi rantai lain (evals/), yang sudah tahu sebab gagalnya.
          const cause = error instanceof LlmUnavailableError ? error.reason : reasonOf(error);
          if (REASONS.indexOf(cause) > REASONS.indexOf(reason)) reason = cause;
        }
      }
      throw new LlmUnavailableError(failures.join("; "), reason, wasCalled);
    },
  };
}
