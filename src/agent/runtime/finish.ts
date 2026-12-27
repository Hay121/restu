import { eq } from "drizzle-orm";
import { agentRuns } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { hasOwnerWritten, hasRunWritten, lockConversation } from "../../domain/conversations/messages.ts";
import {
  answerMessages,
  claimMessages,
  listUnclaimedMessages,
  reopenMessages,
  requeueMessages,
} from "../../domain/conversations/queue.ts";
import { readOrder } from "../../domain/orders/find.ts";
import { markAnnounced } from "../../domain/shipping/shipment.ts";
import { requeueEvent } from "./events.ts";
import { listSteps, type RunRef } from "./history.ts";
import { renewLock, type RunLock } from "./locks.ts";
import { eventNotice, sendNotice } from "./notice.ts";
import { closedPlan } from "./plan.ts";
import { closingReply, unsettledSince } from "./questions.ts";
import { BLOCKED, readStopReason, TAKEN_OVER } from "./state.ts";

const APOLOGY = "Maaf Kak, sistem kami sedang terganggu. Kalau ada yang belum terjawab, tulis lagi sebentar lagi, ya.";

export type Ending = { status: "completed" | "failed" | "cancelled"; note: string };

// Menutup run. Mengembalikan false bila masih ada pesan pelanggan yang harus dijawab agen lebih dulu.
// Baris percakapan dikunci, jadi tidak ada pesan yang bisa masuk di antara pemeriksaan dan penutupan.
export function finish(lock: RunLock, ending: Ending): Promise<boolean> {
  const { tenantId, runId } = lock;
  return withTenant(tenantId, async (tx) => {
    const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, runId));
    if (!run) throw new Error("Run tidak ditemukan.");
    const { conversationId, startedAt } = run;
    if (conversationId) await lockConversation(tx, conversationId);
    await renewLock(tx, lock);

    const stopReason = await readStopReason(tx, run);
    // Pemilik bisa menjeda atau mengambil alih tepat saat run-nya gagal. Pelanggan lalu dilayani pemilik, bukan sistem.
    // Yang diblokir tepat sebelum run-nya selesai juga belum terlayani: pertanyaannya kembali ke antrean.
    const isStopped = stopReason === BLOCKED || (ending.status === "failed" && stopReason !== null);
    const { status, note }: Ending = isStopped ? { status: "cancelled", note: stopReason } : ending;
    if (!conversationId) {
      await closeRun(tx, lock, { status, note }); // Misi: yang membacanya pemilik, jadi tidak ada pelanggan yang dikabari.
      return true;
    }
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

// Peristiwa yang gagal tetap dikabarkan ke pelanggan, begitu juga nomor resi yang lupa disampaikan agennya. Yang dihentikan
// pemilik antre lagi.
async function finishEvent(tx: Tx, run: EventRun, ending: Ending): Promise<boolean> {
  const { shipment } = await readOrder(tx, run.orderId ?? "");
  if (ending.status === "failed" || (ending.status === "completed" && shipment)) await sendEventNotice(tx, run);
  await closeRun(tx, { tenantId: run.tenantId, runId: run.id }, ending);
  if (ending.status === "cancelled") await requeueEvent(tx, run);
  return true;
}

// Kabar dengan kalimat tetap, selama pelanggannya belum tahu: nomor resinya, atau bila kurirnya belum dipesan, bahwa
// uangnya sudah diterima. Tindak lanjut bermula dari agennya sendiri, jadi pelanggannya tidak sedang menunggu kabar.
export async function sendEventNotice(tx: Tx, { tenantId, id: runId, conversationId, orderId, triggerType }: EventRun) {
  if (triggerType === "schedule") return;
  const order = await readOrder(tx, orderId ?? "");
  const { shipment } = order;
  const isTold = shipment ? shipment.announcedAt !== null : await hasRunWritten(tx, runId);
  if (isTold) return;
  const isSent = await sendNotice(tx, { tenantId, conversationId, runId, text: eventNotice(triggerType, order, shipment) });
  if (isSent && shipment) await markAnnounced(tx, shipment.id);
}

async function readClosedPlan(tx: Tx, runId: string) {
  const [run] = await tx.select({ plan: agentRuns.plan }).from(agentRuns).where(eq(agentRuns.id, runId));
  return closedPlan(run?.plan ?? [], await listSteps(tx, runId));
}

// Hanya menutup baris run-nya. Kapan boleh ditutup ditentukan pemanggilnya: finish untuk run yang sedang dikerjakan,
// approvals/decide.ts untuk run yang menunggu restu.
export async function closeRun(tx: Tx, { tenantId, runId }: RunRef, { status, note }: Ending) {
  const outcome = status === "completed" ? { resultSummary: note, plan: await readClosedPlan(tx, runId) } : { error: note };
  const [run] = await tx
    .update(agentRuns)
    .set({ status, finishedAt: new Date(), lockToken: null, lockedUntil: null, ...outcome })
    .where(eq(agentRuns.id, runId))
    .returning({ goal: agentRuns.goal, scope: agentRuns.scope });
  // Misi yang selesai belum tentu dikerjakan: perintah yang tidak bisa dijalankan juga ditutup dengan laporan.
  const work = run?.scope === "mission" ? `Laporan ditulis untuk misi: ${run.goal}` : run?.goal;
  await recordAudit(tx, {
    tenantId,
    actorType: "system",
    actorId: runId,
    action: `run.${status}`,
    entityType: "run",
    entityId: runId,
    summary: status === "completed" ? (work ?? "") : `Restu berhenti: ${note}`,
  });
}
