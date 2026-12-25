import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { agentRuns, agentSteps, approvals, conversations, customers, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { formatSpan, formatWib } from "../../lib/time.ts";
import { isQuestion } from "../approvals/seal.ts";
import { collectSecrets, maskPrivate } from "./mask.ts";
import { readTrace } from "./read.ts";

export const RUNS_SHOWN = 50;

export type ActiveRun = Awaited<ReturnType<typeof listActiveRuns>>[number];
export type RunRow = Awaited<ReturnType<typeof listRuns>>[number];
export type OpenedTrace = NonNullable<Awaited<ReturnType<typeof openTrace>>>;

// Run yang sedang dikerjakan agen, dengan langkah terakhirnya. Yang menunggu restu sudah tampil sebagai kartu, dan peristiwa
// yang antre belum dikerjakan siapa pun.
export async function listActiveRuns(tx: Tx) {
  const runs = await tx.select().from(agentRuns).where(eq(agentRuns.status, "running")).orderBy(asc(agentRuns.startedAt));
  return Promise.all(
    runs.map(async (run) => {
      const { id, goal, events } = await readTrace(tx, run, []);
      return { id, goal, startedAt: run.startedAt, lastStep: events.filter((event) => event.kind === "tool").at(-1)?.sentence ?? null };
    }),
  );
}

// Semua yang pernah dikerjakan agen, terbaru di atas, dengan restu yang diminta dan larangan yang ditemuinya.
export async function listRuns(tx: Tx) {
  const runs = await tx.select().from(agentRuns).orderBy(desc(agentRuns.startedAt)).limit(RUNS_SHOWN);
  const ids = runs.map(({ id }) => id);
  const cards = await tx.select({ runId: approvals.runId, status: approvals.status, card: approvals.card }).from(approvals).where(inArray(approvals.runId, ids));
  const denials = await tx
    .selectDistinct({ runId: agentSteps.runId })
    .from(agentSteps)
    .where(and(inArray(agentSteps.runId, ids), eq(agentSteps.type, "policy"), sql`${agentSteps.payload} ->> 'kind' = 'DENY'`));
  return runs.map(({ id, goal, error, triggerType, status, startedAt, finishedAt }) => ({
    id,
    ...maskPrivate({ goal, error }, []),
    trigger: triggerType,
    status,
    startedAt,
    finishedAt,
    approvals: cards.filter(({ runId }) => runId === id).map((card) => ({ status: card.status, isQuestion: isQuestion(card) })),
    isDenied: denials.some(({ runId }) => runId === id),
  }));
}

// Satu run untuk halamannya sendiri, dengan percakapan asalnya. null bila tidak ada di toko ini.
export async function openTrace(tx: Tx, id: string) {
  const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, id));
  if (!run) return null;
  const { conversationId } = run;
  const [customer] = conversationId
    ? await tx
        .select({ id: customers.id, name: customers.displayName })
        .from(conversations)
        .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
        .where(eq(conversations.id, conversationId))
    : [];
  const { startedAt, finishedAt } = run;
  return {
    ...(await readTrace(tx, run, await secretsOf(tx, customer?.id))),
    // Ditulis di server, karena bentuk tanggal bisa sedikit berbeda antarperamban.
    time: `${formatWib(startedAt)}${finishedAt ? `, selama ${formatSpan(finishedAt.getTime() - startedAt.getTime())}` : ""}`,
    conversationId,
    customerName: customer?.name ?? null,
  };
}

// Alamat dan nomor yang disamarkan: milik satu pelanggan, atau semuanya untuk misi yang bisa menyentuh siapa saja.
async function secretsOf(tx: Tx, customerId: string | undefined) {
  const people = await tx
    .select({ phone: customers.phone, address: customers.address })
    .from(customers)
    .where(customerId ? eq(customers.id, customerId) : undefined);
  const parcels = await tx
    .select({ shipping: orders.shipping })
    .from(orders)
    .where(customerId ? eq(orders.customerId, customerId) : undefined);
  return collectSecrets([people, parcels]);
}
