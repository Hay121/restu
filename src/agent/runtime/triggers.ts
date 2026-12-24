import { setTimeout as sleep } from "node:timers/promises";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { agentRuns, conversations, mandates, tenants } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { listLatestMessages, lockConversation } from "../../domain/conversations/messages.ts";
import { claimMessages, isQueued, listUnansweredMessages, listUnclaimedMessages } from "../../domain/conversations/queue.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { cancelExpiredDrafts } from "../../domain/orders/cancel.ts";
import { listActiveOrders, readOrder } from "../../domain/orders/find.ts";
import { findLatestPayment, isOwed } from "../../domain/payments/bill.ts";
import { findCancelledShipment } from "../../domain/shipping/shipment.ts";
import { pauseStore } from "../../domain/store/pause.ts";
import { countRuns } from "../../domain/store/usage.ts";
import { logError } from "../../lib/logger.ts";
import { withdrawApprovals } from "../approvals/decide.ts";
import { agentLlm } from "../llm/models.ts";
import { checkBreaker } from "../policy/breaker.ts";
import { parseMandate } from "../policy/mandate.ts";
import { CHAT_LIMIT, eventPrompt, openingPrompt } from "../prompts/context.ts";
import { advance } from "./advance.ts";
import { closeOldBills } from "./bills.ts";
import { closeRun } from "./finish.ts";
import { appendStep, type RunRef } from "./history.ts";

export type ConversationRef = { tenantId: string; conversationId: string };

// Keduanya, ditambah satu giliran model terakhir, harus muat di maxDuration rute pemanggilnya (300 detik).
export const QUIET_SECONDS = 4;
export const WORK_SECONDS = 220;
export const CONVERSATIONS_AT_ONCE = 3;

// Dipanggil sesudah respons terkirim. Pelanggan sering mengetik beruntun, jadi agen menunggu sebentar, dan hanya
// pesan yang masih paling baru yang memulai run. Pesan yang sudah diambil run yang sedang berjalan dilewati.
export async function answerCustomer({ messageId, ...conversation }: ConversationRef & { messageId: string }, quietSeconds = QUIET_SECONDS) {
  await sleep(quietSeconds * 1_000);
  const waiting = await withTenant(conversation.tenantId, (tx) => listUnclaimedMessages(tx, conversation.conversationId));
  if (waiting.at(-1)?.id === messageId) await workOn(conversation);
}

// Mengerjakan semua yang tertinggal di satu percakapan, satu per satu: pembayaran yang baru diketahui saat membalas
// pelanggan langsung diurus sesudah balasannya. Tidak ada yang menunggu hasilnya, jadi galatnya hanya dicatat.
export async function workOn({ tenantId, conversationId }: ConversationRef) {
  const deadline = Date.now() + WORK_SECONDS * 1_000;
  try {
    await withdrawApprovals(tenantId);
    let previous: RunRef | null = null;
    while (Date.now() < deadline) {
      const run: RunRef | null = await startNextRun(tenantId, conversationId);
      // Run yang sama muncul lagi berarti ia menunggu restu, dipegang pekerja lain, atau waktunya habis.
      if (!run || run.runId === previous?.runId) return;
      await advance(run, { llm: agentLlm(), deadline });
      await closeOldBills(tenantId); // Tagihan yang baru saja diganti agen.
      previous = run;
    }
  } catch (error) {
    logError("percakapan gagal dikerjakan", { tenantId, conversationId }, error);
  }
}

// Beberapa percakapan sekaligus. Yang tidak kebagian diambil penyapu (api/sync atau tick.ts) sebentar kemudian.
export async function workOnAll(tenantId: string, conversationIds: string[]) {
  await Promise.all(conversationIds.slice(0, CONVERSATIONS_AT_ONCE).map((conversationId) => workOn({ tenantId, conversationId })));
}

type Customer = Awaited<ReturnType<typeof findCustomer>>;
type Start = { status: "running"; startedAt: ReturnType<typeof sql>; mandateVersion: number; autonomyLevel: string };

// Menyiapkan pekerjaan berikutnya di satu percakapan: yang sedang berjalan, lalu peristiwa yang antre, lalu pesan yang belum
// dijawab. null berarti tidak ada yang perlu dikerjakan agen. Baris percakapan dikunci, jadi dua pemicu yang datang
// bersamaan tidak bisa membuat dua run.
export async function startNextRun(tenantId: string, conversationId: string): Promise<RunRef | null> {
  const now = new Date();
  await withTenant(tenantId, (tx) => cancelExpiredDrafts(tx, tenantId, now));

  return withTenant(tenantId, async (tx) => {
    await lockConversation(tx, conversationId);
    const [active] = await tx
      .select({ id: agentRuns.id })
      .from(agentRuns)
      .where(and(eq(agentRuns.conversationId, conversationId), inArray(agentRuns.status, ["running", "waiting_approval"])));
    if (active) return { tenantId, runId: active.id };

    const [conversation] = await tx.select().from(conversations).where(eq(conversations.id, conversationId));
    const [store] = await tx.select().from(tenants);
    const [saved] = await tx.select().from(mandates);
    if (!conversation || !store || !saved) throw new Error("Data percakapan tidak lengkap.");
    if (store.agentPaused || conversation.status !== "agent") return null;

    const event = await nextEvent(tx, tenantId, conversationId);
    const customer = await findCustomer(tx, conversation.customerId);
    const hasQuestion = !customer.isBlocked && (await listUnansweredMessages(tx, conversationId)).some(isQueued);
    if (!event && !hasQuestion) return null;

    const mandate = parseMandate(saved.settings);
    const blown = checkBreaker({ fuse: "runs_per_day", total: (await countRuns(tx, now)) + 1 }, mandate);
    if (blown) {
      await pauseStore(tx, tenantId, blown.reason);
      return null;
    }
    // Jam basis data sesudah kuncinya didapat, jadi balasan pemilik yang lebih dulu tersimpan pasti lebih tua.
    const start: Start = { status: "running", startedAt: sql`clock_timestamp()`, mandateVersion: saved.version, autonomyLevel: mandate.autonomy_level };
    const ref = { tenantId, conversationId };
    return event ? startEventRun(tx, ref, event, customer, start) : startCustomerRun(tx, ref, customer, start);
  });
}

// Peristiwa tertua yang masih perlu diurus. Yang sudah beres, misalnya karena dananya telanjur dikembalikan, ditutup tanpa
// memanggil AI.
async function nextEvent(tx: Tx, tenantId: string, conversationId: string) {
  const isWaiting = and(eq(agentRuns.conversationId, conversationId), eq(agentRuns.status, "queued"));
  for (const run of await tx.select().from(agentRuns).where(isWaiting).orderBy(asc(agentRuns.createdAt))) {
    const order = await readOrder(tx, run.orderId ?? "");
    if (isOwed({ ...order, payment: await findLatestPayment(tx, order.id) })) return { run, order };
    await closeRun(tx, { tenantId, runId: run.id }, { status: "completed", note: "Sudah beres sebelum sempat dikerjakan." });
  }
  return null;
}

async function startEventRun(tx: Tx, { tenantId, conversationId }: ConversationRef, event: NonNullable<Awaited<ReturnType<typeof nextEvent>>>, customer: Customer, start: Start) {
  const { run, order } = event;
  await tx.update(agentRuns).set(start).where(eq(agentRuns.id, run.id));
  const ref = { tenantId, runId: run.id };
  const chat = await listLatestMessages(tx, conversationId, CHAT_LIMIT);
  const cancelled = run.triggerType === "shipment_event" ? await findCancelledShipment(tx, order.id) : null;
  await appendStep(tx, ref, { type: "user_message", payload: eventPrompt({ customer, order, chat, cancelled }) });
  return ref;
}

// Pesan lama yang belum terjawab, misalnya dari run yang gagal, ikut diambil dan dibaca model sebagai bagian dari pertanyaan
// yang sama.
async function startCustomerRun(tx: Tx, { tenantId, conversationId }: ConversationRef, customer: Customer, start: Start) {
  const newMessages = await listUnansweredMessages(tx, conversationId);
  const chat = await listLatestMessages(tx, conversationId, CHAT_LIMIT + newMessages.length);
  const opening = openingPrompt({
    customer,
    activeOrders: await listActiveOrders(tx, customer.id),
    chat: chat.filter((message) => !newMessages.some(({ id }) => id === message.id)).slice(-CHAT_LIMIT),
    newMessages,
  });
  const run = { tenantId, triggerType: "customer_message", scope: "customer", goal: `Menjawab pesan ${customer.displayName}`, conversationId } as const;
  const [saved] = await tx.insert(agentRuns).values({ ...run, ...start }).returning({ id: agentRuns.id });
  if (!saved) throw new Error("Run tidak tersimpan.");

  const ref = { tenantId, runId: saved.id };
  await claimMessages(tx, saved.id, newMessages);
  await appendStep(tx, ref, { type: "user_message", payload: opening });
  return ref;
}
