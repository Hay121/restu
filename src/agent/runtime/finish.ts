import { eq } from "drizzle-orm";
import { agentRuns } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import {
  claimMessages,
  listUnclaimedMessages,
  lockConversation,
  readRecipient,
} from "../../domain/conversations/messages.ts";
import type { RunRef } from "./history.ts";
import { renewLock, type RunLock } from "./locks.ts";
import { sendNotice } from "./notice.ts";

const APOLOGY = "Maaf Kak, sistem kami sedang terganggu. Kalau ada yang belum terjawab, tulis lagi sebentar lagi, ya.";

export type Ending = { status: "completed" | "failed" | "cancelled"; note: string };
export const STOPPED: Ending = { status: "cancelled", note: "dihentikan pemilik" };

// Menutup run. Mengembalikan false bila masih ada pesan pelanggan yang harus dijawab agen lebih dulu.
// Baris percakapan dikunci, jadi tidak ada pesan yang bisa masuk di antara pemeriksaan dan penutupan.
export function finish(lock: RunLock, ending: Ending): Promise<boolean> {
  const { tenantId, runId } = lock;
  return withTenant(tenantId, async (tx) => {
    const [run] = await tx.select({ conversationId: agentRuns.conversationId }).from(agentRuns).where(eq(agentRuns.id, runId));
    if (!run?.conversationId) throw new Error("Run atau percakapannya tidak ditemukan.");
    const { conversationId } = run;
    await lockConversation(tx, conversationId);
    await renewLock(tx, lock);

    const unread = await listUnclaimedMessages(tx, conversationId);
    const { isServedByAgent } = await readRecipient(tx, conversationId);
    // Pemilik bisa menjeda atau mengambil alih tepat saat run-nya gagal. Pelanggan lalu dilayani pemilik, bukan sistem.
    const { status, note } = ending.status === "failed" && !isServedByAgent ? STOPPED : ending;
    if (status === "completed" && isServedByAgent && unread.length > 0) return false;
    if (status === "failed") {
      // Run yang gagal tidak boleh meninggalkan pelanggan tanpa kabar.
      await claimMessages(tx, runId, unread);
      await sendNotice(tx, { tenantId, conversationId, runId, text: APOLOGY });
    }
    await closeRun(tx, lock, { status, note });
    return true;
  });
}

// Hanya menutup baris run-nya. Kapan boleh ditutup ditentukan pemanggilnya: finish untuk run yang sedang dikerjakan,
// approvals/decide.ts untuk run yang menunggu restu.
export async function closeRun(tx: Tx, { tenantId, runId }: RunRef, { status, note }: Ending) {
  const outcome = status === "completed" ? { resultSummary: note } : { error: note };
  await tx
    .update(agentRuns)
    .set({ status, finishedAt: new Date(), lockToken: null, lockedUntil: null, ...outcome })
    .where(eq(agentRuns.id, runId));
  await recordAudit(tx, {
    tenantId,
    actorType: "system",
    actorId: runId,
    action: `run.${status}`,
    entityType: "run",
    entityId: runId,
    summary: status === "completed" ? "Run agen selesai" : `Run agen berhenti: ${note}`,
  });
}
