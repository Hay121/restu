import { eq } from "drizzle-orm";
import { agentRuns, orders } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { hasOwnerWritten, lockConversation } from "../../domain/conversations/messages.ts";
import {
  answerMessages,
  claimMessages,
  listUnclaimedMessages,
  reopenMessages,
  requeueMessages,
} from "../../domain/conversations/queue.ts";
import { eventNotice, requeueEvent } from "./events.ts";
import { listSteps, type RunRef } from "./history.ts";
import { renewLock, type RunLock } from "./locks.ts";
import { sendNotice } from "./notice.ts";
import { closingReply, unsettledSince } from "./questions.ts";
import { readStopReason, TAKEN_OVER } from "./state.ts";

const APOLOGY = "Maaf Kak, sistem kami sedang terganggu. Kalau ada yang belum terjawab, tulis lagi sebentar lagi, ya.";

export type Ending = { status: "completed" | "failed" | "cancelled"; note: string };

// Menutup run. Mengembalikan false bila masih ada pesan pelanggan yang harus dijawab agen lebih dulu.
// Baris percakapan dikunci, jadi tidak ada pesan yang bisa masuk di antara pemeriksaan dan penutupan.
export function finish(lock: RunLock, ending: Ending): Promise<boolean> {
  const { tenantId, runId } = lock;
  return withTenant(tenantId, async (tx) => {
    const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, runId));
    if (!run?.conversationId) throw new Error("Run atau percakapannya tidak ditemukan.");
    const { conversationId, startedAt } = run;
    await lockConversation(tx, conversationId);
    await renewLock(tx, lock);

    const stopReason = await readStopReason(tx, { conversationId, startedAt });
    // Pemilik bisa menjeda atau mengambil alih tepat saat run-nya gagal. Pelanggan lalu dilayani pemilik, bukan sistem.
    const { status, note }: Ending = ending.status === "failed" && stopReason ? { status: "cancelled", note: stopReason } : ending;
    if (run.scope === "event") return finishEvent(tx, { ...run, conversationId }, { status, note });

    const unread = await listUnclaimedMessages(tx, conversationId);

    if (status === "completed") {
      if (!stopReason && unread.length > 0) return false;
      // Yang tidak dibalas agen memang tidak perlu dibalas, misalnya "makasih ya". Kecuali percakapannya sudah di tangan
      // pemilik: di sana yang belum terjawab menunggu balasannya.
      if (stopReason !== TAKEN_OVER) await answerMessages(tx, runId);
    }
    const steps = await listSteps(tx, runId);
    if (status === "failed") {
      // Run yang gagal tidak boleh meninggalkan pelanggan tanpa kabar, dan pertanyaannya belum dianggap beres.
      await claimMessages(tx, runId, unread);
      await reopenMessages(tx, runId, unsettledSince(steps));
      await sendNotice(tx, { tenantId, conversationId, runId, text: APOLOGY });
    }
    await closeRun(tx, lock, { status, note });
    if (status === "cancelled") {
      // Agennya dihentikan selagi mengecek yang baru ia janjikan. Balasan pemilik sudah menjawab semuanya.
      const isUnsettled = closingReply(steps) === null && !(await hasOwnerWritten(tx, conversationId, startedAt));
      if (isUnsettled) await reopenMessages(tx, runId, unsettledSince(steps));
      await requeueMessages(tx, conversationId);
    }
    return true;
  });
}

type EventRun = typeof agentRuns.$inferSelect & { conversationId: string };

// Peristiwa yang gagal tetap dikabarkan ke pelanggan, dan yang dihentikan pemilik antre lagi.
async function finishEvent(tx: Tx, run: EventRun, ending: Ending): Promise<boolean> {
  if (ending.status === "failed") await sendEventNotice(tx, run);
  await closeRun(tx, { tenantId: run.tenantId, runId: run.id }, ending);
  if (ending.status === "cancelled") await requeueEvent(tx, run);
  return true;
}

export async function sendEventNotice(tx: Tx, { tenantId, id: runId, conversationId, orderId, triggerType }: EventRun) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId ?? ""));
  if (order) await sendNotice(tx, { tenantId, conversationId, runId, text: eventNotice(triggerType, order) });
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
