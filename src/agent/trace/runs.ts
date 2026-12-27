import { and, asc, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { agentRuns, agentSteps, approvals, conversations, customers, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { formatSpan, formatWib } from "../../lib/time.ts";
import { isQuestion } from "../approvals/seal.ts";
import type { Activity } from "../runtime/conversations.ts";
import { collectSecrets, maskPrivate } from "./mask.ts";
import { readTrace } from "./read.ts";

const RUNS_SHOWN = 50;

export type ActiveRun = Awaited<ReturnType<typeof listActiveRuns>>[number];
export type RunRow = Awaited<ReturnType<typeof listRuns>>[number];
export type OpenedTrace = NonNullable<Awaited<ReturnType<typeof openTrace>>>;

// Run yang sedang dikerjakan agen, dengan langkahnya yang sedang atau terakhir dikerjakan. Yang menunggu restu sudah tampil
// sebagai kartu, dan peristiwa yang antre belum dikerjakan siapa pun.
export async function listActiveRuns(tx: Tx) {
  const runs = await tx.select().from(agentRuns).where(eq(agentRuns.status, "running")).orderBy(asc(agentRuns.startedAt));
  return Promise.all(
    runs.map(async (run) => {
      const { id, goal, events } = await readTrace(tx, run, []);
      const calls = events.filter((event) => event.kind === "tool");
      const latest = calls.find(({ state }) => state === "running") ?? calls.findLast(({ problem }) => problem?.code !== "SKIPPED");
      return { id, goal, startedAt: run.startedAt, lastStep: latest ? { sentence: latest.sentence, isRunning: latest.state === "running" } : null };
    }),
  );
}

type Conversation = { id: string; activity: Activity; stuckRunId: string | null };

// Run yang membuat sebuah percakapan berhenti: urusan pembayaran atau kiriman yang belum beres, selain itu yang terakhir
// gagal atau dihentikan. Bisa jauh lebih lama daripada run terbarunya. null bila percakapannya tidak macet.
export async function readStuckRun(tx: Tx, { id, activity, stuckRunId }: Conversation, knownSecrets: string[]) {
  if (activity !== "stuck") return null;
  const hasStopped = and(eq(agentRuns.conversationId, id), inArray(agentRuns.status, ["failed", "cancelled"]));
  const isCause = stuckRunId ? eq(agentRuns.id, stuckRunId) : hasStopped;
  const [run] = await tx.select().from(agentRuns).where(isCause).orderBy(desc(agentRuns.startedAt)).limit(1);
  return run ? readTrace(tx, run, knownSecrets) : null;
}

const HAS_CARD = sql`exists (select 1 from ${approvals} where ${approvals.runId} = ${agentRuns.id})`;
const IS_DENIED = sql`exists (select 1 from ${agentSteps} where ${agentSteps.runId} = ${agentRuns.id} and ${agentSteps.type} = 'policy' and ${agentSteps.payload} ->> 'kind' = 'DENY')`;
// Menurut siapa yang ikut menentukan hasilnya. Satu pekerjaan bisa masuk lebih dari satu.
const GROUP = {
  waiting: eq(agentRuns.status, "waiting_approval"),
  // Yang kedaluwarsa tidak diputuskan siapa pun.
  decided: sql`exists (select 1 from ${approvals} where ${approvals.runId} = ${agentRuns.id} and ${approvals.status} in ('approved', 'edited_approved', 'rejected'))`,
  denied: IS_DENIED,
  stopped: inArray(agentRuns.status, ["failed", "cancelled"]),
};
export type RunGroupKey = keyof typeof GROUP;

// Dihitung dari semua yang pernah dikerjakan, bukan hanya yang tampil. unaided: selesai tanpa kartu restu dan tanpa larangan.
export async function countRuns(tx: Tx) {
  const countIf = (condition: SQL | undefined) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
  const [totals] = await tx
    .select({
      all: count(),
      unaided: countIf(and(eq(agentRuns.status, "completed"), sql`not ${HAS_CARD}`, sql`not ${IS_DENIED}`)),
      waiting: countIf(GROUP.waiting),
      decided: countIf(GROUP.decided),
      denied: countIf(GROUP.denied),
      stopped: countIf(GROUP.stopped),
    })
    .from(agentRuns);
  return totals!;
}

// Yang pernah dikerjakan agen, terbaru di atas, dengan hasilnya, restu yang diminta, dan larangan yang ditemuinya.
export async function listRuns(tx: Tx, group: RunGroupKey | null = null) {
  const runs = await tx.select().from(agentRuns).where(group ? GROUP[group] : undefined).orderBy(desc(agentRuns.startedAt)).limit(RUNS_SHOWN);
  const secrets = await secretsOf(tx, undefined);
  const ids = runs.map(({ id }) => id);
  const cards = await tx.select({ runId: approvals.runId, status: approvals.status, card: approvals.card }).from(approvals).where(inArray(approvals.runId, ids));
  const denials = await tx
    .selectDistinct({ runId: agentSteps.runId })
    .from(agentSteps)
    .where(and(inArray(agentSteps.runId, ids), eq(agentSteps.type, "policy"), sql`${agentSteps.payload} ->> 'kind' = 'DENY'`));
  return runs.map(({ id, goal, error, resultSummary: summary, triggerType, status, startedAt, finishedAt }) => ({
    id,
    ...maskPrivate({ goal, error, summary }, secrets),
    trigger: triggerType,
    status,
    startedAt,
    finishedAt,
    approvals: cards.filter(({ runId }) => runId === id).map((row) => ({ status: row.status, isQuestion: isQuestion(row), title: maskPrivate(row.card.title, secrets) })),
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
