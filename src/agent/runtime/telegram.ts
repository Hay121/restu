import { and, asc, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import { agentRuns, approvals, conversations, customers, telegramCards, telegramLinks, tenants } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { listUnclaimedMessages } from "../../domain/conversations/queue.ts";
import { listStoresBehind } from "../../domain/telegram/link.ts";
import { ProviderError } from "../../integrations/errors.ts";
import { editMessage, sendMessage } from "../../integrations/telegram/client.ts";
import { env } from "../../lib/env.ts";
import { logError } from "../../lib/logger.ts";
import { addMinutes } from "../../lib/time.ts";
import { cardMessage } from "../approvals/telegram-card.ts";

const TURN_MINUTES = 2; // Lebih lama dari satu panggilan ke Telegram beserta semua percobaannya.

// Menyamakan pesan di Telegram dengan Kartu Restu di basis data: yang belum ada dikirim, yang sudah berubah disunting. Boleh
// dipanggil kapan saja, juga bersamaan. Telegram yang bermasalah tidak pernah menggagalkan pemanggilnya.
export async function syncTelegram(tenantId: string): Promise<void> {
  if (!env().FEATURE_TELEGRAM) return;
  try {
    // Dibaca ulang tiap kali, jadi yang berubah selagi satu pesan dikirim langsung diurus sesudahnya.
    for (let job = await takeJob(tenantId); job; job = await takeJob(tenantId)) await saveResult(tenantId, job, await deliver(job));
  } catch (error) {
    // Gilirannya dibiarkan habis sendiri, jadi Telegram yang sedang bermasalah baru dicoba lagi dua menit kemudian.
    logError("kartu belum sama dengan yang di Telegram", { tenantId }, error);
  }
}

// Untuk penyapu. Bersamaan, jadi satu toko yang lambat tidak menahan yang lain.
export async function syncStoresBehind(max: number) {
  if (!env().FEATURE_TELEGRAM) return;
  await Promise.all((await listStoresBehind(max)).map((tenantId) => syncTelegram(tenantId)));
}

type Job = NonNullable<Awaited<ReturnType<typeof takeJob>>>;
type Result = Pick<typeof telegramCards.$inferInsert, "messageId" | "state">;

// Mengambil satu pekerjaan beserta gilirannya. null bila semuanya sudah sama, atau sedang dikerjakan yang lain: yang sedang
// bekerja membaca ulang sesudah selesai, jadi perubahan barunya tidak terlewat.
function takeJob(tenantId: string, now = new Date()) {
  return withTenant(tenantId, async (tx) => {
    const [link] = await tx.select().from(telegramLinks).where(isNotNull(telegramLinks.chatId)).for("no key update");
    if (!link?.chatId || (link.busyUntil && link.busyUntil > now)) return null;
    const work = await findWork(tx, now);
    if (!work) return null;
    const busyUntil = addMinutes(now, TURN_MINUTES);
    await tx.update(telegramLinks).set({ busyUntil });
    return { ...work, chatId: link.chatId, busyUntil };
  });
}

// Kartu tertua yang belum sama dengan pesannya: belum dikirim, sudah selesai, atau pelanggannya menulis lagi.
async function findWork(tx: Tx, now: Date) {
  const isUnsent = and(isNull(telegramCards.state), eq(approvals.status, "pending"), gt(approvals.expiresAt, now));
  const candidates = await tx
    .select({ approval: approvals, sent: telegramCards, conversationId: conversations.id, customerName: customers.displayName, storeName: tenants.name })
    .from(approvals)
    .innerJoin(tenants, eq(tenants.id, approvals.tenantId))
    .leftJoin(agentRuns, and(eq(agentRuns.tenantId, approvals.tenantId), eq(agentRuns.id, approvals.runId))) // Usulan batas tidak punya run.
    .leftJoin(conversations, and(eq(conversations.tenantId, agentRuns.tenantId), eq(conversations.id, agentRuns.conversationId)))
    .leftJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .leftJoin(telegramCards, and(eq(telegramCards.tenantId, approvals.tenantId), eq(telegramCards.approvalId, approvals.id)))
    .where(or(isUnsent, eq(telegramCards.state, "open")))
    .orderBy(asc(approvals.createdAt));

  for (const { sent, conversationId, ...shown } of candidates) {
    const isOver = shown.approval.status !== "pending";
    const newMessages = isOver || !conversationId ? [] : (await listUnclaimedMessages(tx, conversationId)).map(({ body }) => body);
    if (sent && !isOver && newMessages.length <= sent.messagesSeen) continue;
    const message = cardMessage({ ...shown, newMessages });
    return { approvalId: shown.approval.id, messageId: sent?.messageId ?? null, messagesSeen: newMessages.length, isOver, message };
  }
  return null;
}

async function deliver({ chatId, messageId, isOver, message }: Job): Promise<Result> {
  try {
    if (messageId === null) return { messageId: await sendMessage({ chatId, ...message }), state: "open" };
    await editMessage({ chatId, messageId, ...message });
    return { messageId, state: isOver ? "closed" : "open" };
  } catch (error) {
    // Ditolak berarti mengulangnya tidak menolong: botnya diblokir, pesannya sudah dihapus dari chatnya, atau isinya memang
    // sudah sama. Selama kartunya masih menunggu, hasil akhirnya nanti tetap disusulkan supaya tombolnya hilang.
    if (error instanceof ProviderError && error.kind === "rejected") return { messageId, state: messageId === null ? "failed" : isOver ? "closed" : "open" };
    throw error;
  }
}

// Mencatat hasilnya dan melepas gilirannya. Bila gilirannya bukan milik kita lagi, misalnya karena akunnya baru dilepas atau
// diganti, tidak ada yang dicatat, jadi tombol di pesan yang telanjur terkirim tidak menemukan tokonya.
async function saveResult(tenantId: string, { approvalId, chatId, messagesSeen, busyUntil }: Job, { messageId, state }: Result) {
  await withTenant(tenantId, async (tx) => {
    const [link] = await tx.update(telegramLinks).set({ busyUntil: null }).where(eq(telegramLinks.busyUntil, busyUntil)).returning({ chatId: telegramLinks.chatId });
    if (!link) return;
    await tx
      .insert(telegramCards)
      .values({ tenantId, approvalId, chatId, messageId, messagesSeen, state })
      .onConflictDoUpdate({ target: [telegramCards.tenantId, telegramCards.approvalId], set: { messagesSeen, state } });
  });
}
