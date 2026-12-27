import { and, eq, inArray, ne } from "drizzle-orm";
import { agentRuns, conversations, customers, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { isQueued, listUnansweredMessages } from "../../domain/conversations/queue.ts";
import { listStuckEvents } from "./events.ts";

// Lebih lama dari jeda mengetik (triggers.ts), jadi pesan yang baru masuk ditunggu pekerjanya sendiri dulu.
const MISSED_AFTER_MS = 8_000;

// working: sedang atau segera dikerjakan agen. stopping: dihentikan pemilik, tinggal menyelesaikan satu langkah.
// waiting: menunggu keputusan pemilik. stuck: ada yang belum terjawab atau belum diurus, dan agen tidak akan mencobanya
// sendiri lagi.
export type Activity = "idle" | "working" | "stopping" | "waiting" | "stuck";

type ActiveRun = { status: string; lockedUntil: Date | null; createdAt: Date };
type Message = Awaited<ReturnType<typeof listUnansweredMessages>>[number];
type Service = { isStopped: boolean; isBlocked: boolean; isEventStuck: boolean };

// Semua percakapan di toko ini dan keadaannya. Dihitung di satu tempat, supaya kabar di layar, tombolnya, dan penyapu
// (api/sync dan tick.ts) selalu sejalan. isAbandoned berarti tidak ada pekerja yang memegangnya, jadi siapa saja boleh melanjutkan.
export async function listConversations(tx: Tx, now = Date.now()) {
  const [store] = await tx.select({ isPaused: tenants.agentPaused }).from(tenants);
  const rows = await tx
    .select({
      id: conversations.id,
      status: conversations.status,
      customerId: customers.id,
      customerName: customers.displayName,
      isBlocked: customers.isBlocked,
    })
    .from(conversations)
    .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .where(ne(conversations.status, "closed"))
    .orderBy(customers.displayName);
  const runs = await tx
    .select({ conversationId: agentRuns.conversationId, status: agentRuns.status, goal: agentRuns.goal, lockedUntil: agentRuns.lockedUntil, createdAt: agentRuns.createdAt })
    .from(agentRuns)
    .where(inArray(agentRuns.status, ["queued", "running", "waiting_approval"]));
  const messages = await listUnansweredMessages(tx);
  const stuckEvents = await listStuckEvents(tx);

  return rows.map(({ id, status, customerId, customerName, isBlocked }) => {
    const isTakenOver = status !== "agent";
    const here = runs.filter(({ conversationId }) => conversationId === id);
    const run = here.find((one) => one.status !== "queued") ?? here[0];
    const unanswered = messages.filter(({ conversationId }) => conversationId === id);
    const stuckEvent = stuckEvents.find(({ conversationId }) => conversationId === id);
    const openEvent = here.find((one) => one.status === "queued") ?? stuckEvent;
    const service = { isStopped: isTakenOver || store?.isPaused === true, isBlocked, isEventStuck: stuckEvent !== undefined };
    const { activity, heldUntil } = situationOf(run, unanswered, service);
    const isIdle = activity === "idle" && !isTakenOver;
    return {
      id,
      customerId,
      customerName,
      isBlocked,
      isTakenOver,
      unanswered: unanswered.map(({ body }) => body),
      activity,
      // Pembayaran atau kiriman yang belum diurus, misalnya "Mengurus pembayaran KTH-1016". Selama percakapannya dipegang
      // pemilik, tidak ada yang mengurusnya.
      openTask: openEvent?.goal ?? null,
      // Selama Restu dijeda, yang belum dikerjakan tidak dikerjakan siapa pun.
      isOnHold: store?.isPaused === true && isIdle && (openEvent !== undefined || (unanswered.length > 0 && !isBlocked)),
      stuckRunId: stuckEvent?.id ?? null, // Pembayaran atau kiriman yang belum selesai diurus.
      isAbandoned: heldUntil !== undefined && heldUntil < now,
    };
  });
}

// heldUntil hanya ada bila memang ada yang harus dikerjakan agen.
function situationOf(run: ActiveRun | undefined, unanswered: Message[], { isStopped, isBlocked, isEventStuck }: Service): { activity: Activity; heldUntil?: number } {
  if (run?.status === "waiting_approval") return { activity: "waiting" };
  if (run?.status === "running") return { activity: isStopped ? "stopping" : "working", heldUntil: run.lockedUntil?.getTime() ?? 0 };
  if (isStopped) return { activity: "idle" };
  if (run) return { activity: "working", heldUntil: run.createdAt.getTime() + MISSED_AFTER_MS }; // Peristiwa yang antre.
  if (isBlocked || unanswered.length === 0) return { activity: isEventStuck ? "stuck" : "idle" };
  // Yang dilihat pesan terbaru: selama pelanggan masih mengetik, pekerja pesan terakhirnya yang akan memulai.
  const newest = unanswered.findLast(isQueued);
  return newest ? { activity: "working", heldUntil: newest.createdAt.getTime() + MISSED_AFTER_MS } : { activity: "stuck" };
}
