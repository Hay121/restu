import { and, count, countDistinct, eq, gte, inArray, isNotNull, min, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { agentRuns, agentSteps, approvals, auditLog, messages, orders } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import type { AuditAction } from "../../domain/audit/actions.ts";
import { addHours, startOfDay } from "../../lib/time.ts";

// Menit yang habis bila satu langkah dikerjakan sendiri. MASIH ANGGAPAN, belum diukur. Hasil uji waktu dengan penjual
// (PRD §12.1) cukup ditulis di sini, karena layarnya menampilkan angka yang sama.
const REPLY = { label: "Membalas pelanggan", minutes: 1 };
const ORDER_STEPS: { action: AuditAction; label: string; minutes: number }[] = [
  { action: "order.draft_saved", label: "Menghitung pesanan dan ongkir", minutes: 3 },
  { action: "order.billed", label: "Membuat tagihan", minutes: 2 },
  { action: "order.courier_booked", label: "Memesan kurir", minutes: 3 },
  { action: "order.refunded", label: "Mengembalikan uang", minutes: 5 },
];

const DECIDED_BY_OWNER = ["approved", "edited_approved", "rejected"] as const;

export type Both<T> = { today: T; week: T }; // week: tujuh hari, termasuk hari ini.
export type Impact = Awaited<ReturnType<typeof readImpact>>;

// Angka Dasbor Dampak (PRD §7.5 S2 dan §12.1), semuanya dari catatan yang memang sudah ada.
export async function readImpact(tx: Tx, now = new Date()) {
  const midnight = startOfDay(now);
  const from = { today: midnight, week: addHours(midnight, -6 * 24) };
  const steps = await countSteps(tx, from);
  const savedIn = (key: keyof Both<number>) => steps.reduce((total, step) => total + step[key] * step.minutes, 0);
  const { decided, medianMs } = await readDecisions(tx, from);
  return {
    orders: await countFinished(tx, from),
    steps,
    savedMinutes: { today: savedIn("today"), week: savedIn("week") },
    decided,
    medianMs,
    held: await countHeld(tx, from),
  };
}

// Kuerinya sudah dibatasi tujuh hari, jadi hari ini tinggal disaring di dalamnya.
const inBoth = (value: SQL, at: PgColumn, from: Both<Date>) => ({
  today: sql<number>`${value} filter (where ${gte(at, from.today)})`.mapWith(Number),
  week: sql<number>`${value}`.mapWith(Number),
});

// Langkah yang dikerjakan agen. Tiap langkah dihitung sekali untuk satu pesanan, walau drafnya diperbarui berkali-kali.
async function countSteps(tx: Tx, from: Both<Date>) {
  const [replies] = await tx
    .select(inBoth(count(), messages.createdAt, from))
    .from(messages)
    .where(and(eq(messages.sender, "agent"), gte(messages.createdAt, from.week)));
  const rows = await tx
    .select({ action: auditLog.action, ...inBoth(countDistinct(auditLog.entityId), auditLog.createdAt, from) })
    .from(auditLog)
    .where(and(eq(auditLog.actorType, "agent"), inArray(auditLog.action, ORDER_STEPS.map(({ action }) => action)), gte(auditLog.createdAt, from.week)))
    .groupBy(auditLog.action);
  const none = { today: 0, week: 0 };
  return [
    { ...REPLY, ...(replies ?? none) },
    ...ORDER_STEPS.map(({ action, label, minutes }) => {
      const { today, week } = rows.find((row) => row.action === action) ?? none;
      return { label, minutes, today, week };
    }),
  ];
}

// Lamanya dihitung sejak diminta sampai diputuskan, termasuk selama pemilik belum membuka layarnya. Usulan Naik Kepercayaan
// tidak ikut, karena tidak ada pelanggan atau misi yang menunggunya.
async function readDecisions(tx: Tx, from: Both<Date>) {
  const at = approvals.decidedAt;
  const isInWeek = and(eq(approvals.kind, "action"), inArray(approvals.status, [...DECIDED_BY_OWNER]), gte(at, from.week));
  const median = inBoth(sql`percentile_cont(0.5) within group (order by extract(epoch from ${at} - ${approvals.createdAt}) * 1000)`, at, from);
  const [counts] = await tx.select(inBoth(count(), at, from)).from(approvals).where(isInWeek);
  const [medianMs] = await tx.select(median).from(approvals).where(isInWeek);
  return { decided: counts ?? { today: 0, week: 0 }, medianMs: (medianMs ?? { today: null, week: null }) as Both<number | null> };
}

// Permintaan agen yang ditolak mesin kebijakan.
async function countHeld(tx: Tx, from: Both<Date>) {
  const isDenied = and(eq(agentSteps.type, "policy"), sql`${agentSteps.payload}->>'kind' = 'DENY'`);
  const [held] = await tx
    .select(inBoth(count(), agentSteps.createdAt, from))
    .from(agentSteps)
    .where(and(isDenied, gte(agentSteps.createdAt, from.week)));
  return held ?? { today: 0, week: 0 };
}

// Pesanan dari percakapan yang paketnya sudah sampai, dan berapa di antaranya selesai tanpa pemilik (alone).
async function countFinished(tx: Tx, from: Both<Date>) {
  const finished = await listFinished(tx, from.week);
  const touches = await listOwnerTouches(tx, finished);
  const isAlone = (order: Finished) =>
    !touches.orderIds.has(order.id) &&
    !touches.inChats.some(({ conversationId, at }) => conversationId === order.conversationId && at >= order.startedAt && at <= order.at);
  const countFrom = (start: Date) => {
    const inTime = finished.filter(({ at }) => at >= start);
    return { total: inTime.length, alone: inTime.filter(isAlone).length };
  };
  return { today: countFrom(from.today), week: countFrom(from.week) };
}

type Finished = Awaited<ReturnType<typeof listFinished>>[number];

// startedAt: saat agen mulai mengerjakan pesan yang melahirkan pesanannya. Pertanyaannya ke pemilik bisa mendahului drafnya.
async function listFinished(tx: Tx, since: Date) {
  const isBefore = and(eq(agentRuns.conversationId, orders.conversationId), sql`${agentRuns.startedAt} <= ${orders.createdAt}`);
  const startedAt = sql`coalesce((select max(${agentRuns.startedAt}) from ${agentRuns} where ${isBefore}), ${orders.createdAt})`;
  return tx
    .select({
      id: orders.id,
      conversationId: orders.conversationId,
      startedAt: startedAt.mapWith(orders.createdAt),
      at: min(auditLog.createdAt).mapWith(orders.createdAt),
    })
    .from(auditLog)
    .innerJoin(orders, eq(sql`${orders.id}::text`, auditLog.entityId))
    .where(and(eq(auditLog.action, "order.delivered" satisfies AuditAction), isNotNull(orders.conversationId), gte(auditLog.createdAt, since)))
    .groupBy(orders.tenantId, orders.id);
}

// Pemilik ikut mengurus bila ia bertindak atas pesanannya, merestui aksi atasnya, atau, selama pesanannya berjalan,
// memutuskan restu, membalas, atau mengambil alih di percakapannya.
async function listOwnerTouches(tx: Tx, finished: Finished[]) {
  const chatIds = finished.flatMap(({ conversationId }) => conversationId ?? []);
  const isByOwner = eq(auditLog.actorType, "owner");
  const onOrders = await tx
    .selectDistinct({ id: auditLog.entityId })
    .from(auditLog)
    .where(and(inArray(auditLog.entityId, finished.map(({ id }) => id)), or(isByOwner, sql`${auditLog.data}->>'approval_id' is not null`)));
  const acts = await tx
    .select({ conversationId: auditLog.entityId, at: auditLog.createdAt })
    .from(auditLog)
    .where(and(isByOwner, inArray(auditLog.entityId, chatIds)));
  const decisions = await tx
    .select({ conversationId: agentRuns.conversationId, at: approvals.decidedAt })
    .from(approvals)
    .innerJoin(agentRuns, and(eq(agentRuns.tenantId, approvals.tenantId), eq(agentRuns.id, approvals.runId)))
    .where(and(inArray(approvals.status, [...DECIDED_BY_OWNER]), inArray(agentRuns.conversationId, chatIds)));
  return { orderIds: new Set(onOrders.map(({ id }) => id)), inChats: [...acts, ...decisions].flatMap(({ conversationId, at }) => (at ? { conversationId, at } : [])) };
}
