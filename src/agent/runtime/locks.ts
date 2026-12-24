import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { agentRuns } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import type { RunRef } from "./history.ts";

// Harus lebih lama dari satu langkah terpanjang, yaitu satu giliran LLM dengan semua model cadangannya.
export const LOCK_SECONDS = 90;

export type RunLock = RunRef & { token: string };

export class LockLostError extends Error {}

const untilLater = sql`now() + make_interval(secs => ${LOCK_SECONDS})`;

// Satu run dikerjakan satu pekerja. null berarti run sudah selesai atau sedang dipegang pekerja lain.
export async function acquireLock({ tenantId, runId }: RunRef): Promise<RunLock | null> {
  const token = randomUUID();
  const taken = await withTenant(tenantId, (tx) =>
    tx
      .update(agentRuns)
      .set({ status: "running", lockToken: token, lockedUntil: untilLater })
      .where(
        and(
          eq(agentRuns.id, runId),
          inArray(agentRuns.status, ["queued", "running"]),
          or(isNull(agentRuns.lockedUntil), lt(agentRuns.lockedUntil, sql`now()`)),
        ),
      )
      .returning({ id: agentRuns.id }),
  );
  return taken.length > 0 ? { tenantId, runId, token } : null;
}

// Setiap penulisan atas nama run lewat sini, kecuali penutupannya (finish.ts). Kunci diperpanjang di awal transaksi yang
// sama: bila tokennya sudah diganti pekerja lain, seluruh transaksi batal dan tidak ada yang sempat tertulis.
export function write<T>(lock: RunLock, run: (tx: Tx) => Promise<T>): Promise<T> {
  return withTenant(lock.tenantId, async (tx) => {
    await renewLock(tx, lock);
    return run(tx);
  });
}

export async function renewLock(tx: Tx, { runId, token }: RunLock) {
  const held = await tx
    .update(agentRuns)
    .set({ lockedUntil: untilLater })
    .where(and(eq(agentRuns.id, runId), eq(agentRuns.lockToken, token)))
    .returning({ id: agentRuns.id });
  if (held.length === 0) throw new LockLostError("Run ini sudah dipegang pekerja lain.");
}

// Dipakai saat pekerja menunggu tanpa menulis apa pun.
export const extendLock = (lock: RunLock) => withTenant(lock.tenantId, (tx) => renewLock(tx, lock));

export async function releaseLock({ tenantId, runId, token }: RunLock) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(agentRuns)
      .set({ lockToken: null, lockedUntil: null })
      .where(and(eq(agentRuns.id, runId), eq(agentRuns.lockToken, token))),
  );
}
