import { and, eq, inArray, isNotNull, isNull, max } from "drizzle-orm";
import { agentRuns, conversations, customers, messages, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

// Lebih lama dari jeda mengetik (triggers.ts), jadi pesan yang baru masuk ditunggu pekerjanya sendiri dulu.
const MISSED_AFTER_MS = 8_000;

// Percakapan yang masih harus dikerjakan agen di toko ini. isAbandoned berarti tidak ada pekerja yang memegangnya, jadi
// siapa saja boleh melanjutkannya. Yang menunggu restu tidak termasuk: di sana yang ditunggu pemiliknya.
export async function readBacklog(tx: Tx, now = Date.now()) {
  const runs = await tx
    .select({ conversationId: agentRuns.conversationId, status: agentRuns.status, lockedUntil: agentRuns.lockedUntil })
    .from(agentRuns)
    .where(and(isNotNull(agentRuns.conversationId), inArray(agentRuns.status, ["queued", "running", "waiting_approval"])));
  // Yang dilihat pesan terbaru: selama pelanggan masih mengetik, pekerja pesan terakhirnya yang akan memulai.
  const unanswered = await tx
    .select({ conversationId: messages.conversationId, newestAt: max(messages.createdAt) })
    .from(messages)
    .innerJoin(conversations, and(eq(conversations.tenantId, messages.tenantId), eq(conversations.id, messages.conversationId)))
    .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
    .innerJoin(tenants, eq(tenants.id, conversations.tenantId))
    .where(
      and(
        eq(messages.sender, "customer"),
        isNull(messages.runId),
        eq(conversations.status, "agent"),
        eq(customers.isBlocked, false),
        eq(tenants.agentPaused, false),
      ),
    )
    .groupBy(messages.conversationId);

  const working = runs
    .filter(({ status }) => status !== "waiting_approval")
    .map(({ conversationId, lockedUntil }) => ({ conversationId: conversationId ?? "", isAbandoned: (lockedUntil?.getTime() ?? 0) < now }));
  const missed = unanswered
    .filter(({ conversationId }) => !runs.some((run) => run.conversationId === conversationId))
    .map(({ conversationId, newestAt }) => ({ conversationId, isAbandoned: now - (newestAt?.getTime() ?? 0) > MISSED_AFTER_MS }));
  return [...working, ...missed];
}
