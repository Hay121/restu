import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, inArray } from "drizzle-orm";
import { agentRuns, conversations, mandates, tenants } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { listLatestMessages, lockConversation } from "../../domain/conversations/messages.ts";
import { claimMessages, isQueued, listUnansweredMessages, listUnclaimedMessages } from "../../domain/conversations/queue.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { cancelExpiredDrafts } from "../../domain/orders/cancel.ts";
import { listActiveOrders } from "../../domain/orders/find.ts";
import { pauseStore } from "../../domain/store/pause.ts";
import { countRuns } from "../../domain/store/usage.ts";
import { logError } from "../../lib/logger.ts";
import { withdrawApprovals } from "../approvals/decide.ts";
import { agentLlm } from "../llm/models.ts";
import { checkBreaker } from "../policy/breaker.ts";
import { parseMandate } from "../policy/mandate.ts";
import { CHAT_LIMIT, openingPrompt } from "../prompts/context.ts";
import { advance } from "./advance.ts";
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

// Mengerjakan apa pun yang tertinggal di satu percakapan. Tidak ada yang menunggu hasilnya, jadi galatnya hanya dicatat.
export async function workOn({ tenantId, conversationId }: ConversationRef) {
  try {
    await withdrawApprovals(tenantId);
    const run = await startCustomerRun(tenantId, conversationId);
    if (run) await advance(run, { llm: agentLlm(), deadline: Date.now() + WORK_SECONDS * 1_000 });
  } catch (error) {
    logError("percakapan gagal dikerjakan", { tenantId, conversationId }, error);
  }
}

// Beberapa percakapan sekaligus. Yang tidak kebagian diambil penyapu (api/sync atau tick.ts) sebentar kemudian.
export async function workOnAll(tenantId: string, conversationIds: string[]) {
  await Promise.all(conversationIds.slice(0, CONVERSATIONS_AT_ONCE).map((conversationId) => workOn({ tenantId, conversationId })));
}

// Menyiapkan run untuk pesan yang masih antre. null berarti tidak ada yang perlu dikerjakan agen. Pesan lama yang belum
// terjawab, misalnya dari run yang gagal, ikut diambil dan dibaca model sebagai bagian dari pertanyaan yang sama.
// Baris percakapan dikunci, jadi dua pemicu yang datang bersamaan tidak bisa membuat dua run.
export async function startCustomerRun(tenantId: string, conversationId: string): Promise<RunRef | null> {
  const now = new Date();
  await withTenant(tenantId, (tx) => cancelExpiredDrafts(tx, tenantId, now));

  return withTenant(tenantId, async (tx) => {
    await lockConversation(tx, conversationId);
    const [active] = await tx
      .select({ id: agentRuns.id })
      .from(agentRuns)
      .where(and(eq(agentRuns.conversationId, conversationId), inArray(agentRuns.status, ["queued", "running", "waiting_approval"])));
    if (active) return { tenantId, runId: active.id };

    const newMessages = await listUnansweredMessages(tx, conversationId);
    const [conversation] = await tx.select().from(conversations).where(eq(conversations.id, conversationId));
    const [store] = await tx.select().from(tenants);
    const [saved] = await tx.select().from(mandates);
    if (!conversation || !store || !saved) throw new Error("Data percakapan tidak lengkap.");
    const mandate = parseMandate(saved.settings);

    const customer = await findCustomer(tx, conversation.customerId);
    if (!newMessages.some(isQueued) || store.agentPaused || conversation.status !== "agent" || customer.isBlocked) return null;

    const blown = checkBreaker({ fuse: "runs_per_day", total: (await countRuns(tx, now)) + 1 }, mandate);
    if (blown) {
      await pauseStore(tx, tenantId, blown.reason);
      return null;
    }

    const chat = await listLatestMessages(tx, conversationId, CHAT_LIMIT + newMessages.length);
    const opening = openingPrompt({
      customer,
      activeOrders: await listActiveOrders(tx, customer.id),
      chat: chat.filter((message) => !newMessages.some(({ id }) => id === message.id)).slice(-CHAT_LIMIT),
      newMessages,
    });
    const [run] = await tx
      .insert(agentRuns)
      .values({
        tenantId,
        triggerType: "customer_message",
        scope: "customer",
        goal: `Menjawab pesan ${customer.displayName}`,
        conversationId,
        mandateVersion: saved.version,
        autonomyLevel: mandate.autonomy_level,
      })
      .returning({ id: agentRuns.id });
    if (!run) throw new Error("Run tidak tersimpan.");

    const ref = { tenantId, runId: run.id };
    await claimMessages(tx, run.id, newMessages);
    await appendStep(tx, ref, { type: "user_message", payload: opening });
    return ref;
  });
}
