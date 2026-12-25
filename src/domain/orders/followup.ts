import { and, desc, eq, inArray, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { conversations, orders, scheduledJobs, type FOLLOW_UP_TOPICS } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { addHours, formatWib, startOfDay } from "../../lib/time.ts";
import { recordAudit } from "../audit/record.ts";
import { BusinessError } from "../errors.ts";
import type { OrderStatus } from "./list.ts";

// Tindak lanjut yang dijadwalkan agen untuk satu pesanan: pengingat untuk dirinya sendiri, bukan pesan untuk pelanggan.

type Topic = (typeof FOLLOW_UP_TOPICS)[number];

// Yang masih ditunggu dari satu pesanan. null berarti tidak ada yang perlu ditindaklanjuti.
export function awaitedOf(status: OrderStatus): Topic | null {
  if (status === "awaiting_payment") return "payment";
  return status === "processing" || status === "shipped" ? "shipment" : null;
}

const OPENING_HOUR = 8;
const CLOSING_HOUR = 20;

// Digeser ke antara pukul 08.00 dan 20.00 WIB. Pelanggan tidak ditagih tengah malam, dan kartu restunya tidak kedaluwarsa
// selagi pemiliknya tidur.
export function followUpTime(now: Date, hours: number): Date {
  const wanted = addHours(now, hours);
  const midnight = startOfDay(wanted);
  const opening = addHours(midnight, OPENING_HOUR);
  if (wanted < opening) return opening;
  return wanted < addHours(midnight, CLOSING_HOUR) ? wanted : addHours(opening, 24);
}

// Yang masih menunggu waktunya dan masih ada gunanya.
export async function listWaitingFollowUps(tx: Tx, orderIds: string[]) {
  const jobs = await tx
    .select({ orderId: scheduledJobs.orderId, at: scheduledJobs.runAt, note: scheduledJobs.note, topic: scheduledJobs.topic, status: orders.status })
    .from(scheduledJobs)
    .innerJoin(orders, and(eq(orders.tenantId, scheduledJobs.tenantId), eq(orders.id, scheduledJobs.orderId)))
    .where(and(inArray(scheduledJobs.orderId, orderIds), isNull(scheduledJobs.startedAt)));
  return jobs.filter(({ topic, status }) => topic === awaitedOf(status)).map(({ orderId, at, note }) => ({ orderId, at, note }));
}

export const countFollowUps = (tx: Tx, orderId: string) => tx.$count(scheduledJobs, eq(scheduledJobs.orderId, orderId));

type FollowUp = { tenantId: string; runId: string; order: { id: string; code: string }; topic: Topic; at: Date; note: string; now: Date };

export async function scheduleFollowUp(tx: Tx, { tenantId, runId, order, topic, at, note, now }: FollowUp) {
  // Jadwal lama yang tidak berlaku lagi, misalnya menunggu pembayaran yang sudah masuk, memberi tempat untuk yang baru.
  const isOutdated = and(eq(scheduledJobs.orderId, order.id), isNull(scheduledJobs.startedAt), ne(scheduledJobs.topic, topic));
  await tx.update(scheduledJobs).set({ startedAt: now }).where(isOutdated);
  const saved = await tx.insert(scheduledJobs).values({ tenantId, orderId: order.id, topic, note, runAt: at }).onConflictDoNothing().returning({ id: scheduledJobs.id });
  if (saved.length === 0) throw new BusinessError("ALREADY_SCHEDULED", `Tindak lanjut ${order.code} baru saja dijadwalkan pekerjaan lain.`);
  await recordAudit(tx, {
    tenantId,
    actorType: "agent",
    actorId: runId,
    action: "order.followup_scheduled",
    entityType: "order",
    entityId: order.id,
    summary: `Tindak lanjut ${order.code} dijadwalkan ${formatWib(at)}`,
  });
}

// Mengambil semua yang waktunya sudah tiba. UPDATE mengunci barisnya, jadi dua penyapu yang datang bersamaan tidak mengambil
// yang sama. Hasilnya hanya pesanan yang masih perlu diperiksa agen.
export async function takeDueFollowUps(tx: Tx, { tenantId, now }: { tenantId: string; now: Date }): Promise<string[]> {
  const isDue = and(isNull(scheduledJobs.startedAt), lte(scheduledJobs.runAt, now));
  const due = await tx.update(scheduledJobs).set({ startedAt: now }).where(isDue).returning({ orderId: scheduledJobs.orderId, topic: scheduledJobs.topic });
  const needed: string[] = [];
  for (const { orderId, topic } of due) {
    const [order] = await tx.select({ code: orders.code, status: orders.status }).from(orders).where(eq(orders.id, orderId));
    if (!order) throw new Error("Pesanan yang dijadwalkan tidak ditemukan.");
    const isNeeded = topic === awaitedOf(order.status);
    if (isNeeded) needed.push(orderId);
    await recordAudit(tx, {
      tenantId,
      actorType: "system",
      action: "order.followup_due",
      entityType: "order",
      entityId: orderId,
      summary: isNeeded ? `Waktu tindak lanjut ${order.code} tiba` : `Tindak lanjut ${order.code} tidak diperlukan lagi`,
    });
  }
  return needed;
}

// Jadwal yang sudah tiba dan masih perlu dikerjakan. null bila yang ditunggu sudah terjadi, atau pelanggannya menulis sendiri
// sesudahnya: ia dilayani run pelanggan, jadi tidak perlu diingatkan lagi.
export async function findStartedFollowUp(tx: Tx, orderId: string): Promise<{ note: string; startedAt: Date } | null> {
  const isOpen = and(eq(conversations.tenantId, orders.tenantId), eq(conversations.customerId, orders.customerId), ne(conversations.status, "closed"));
  const [job] = await tx
    .select({ topic: scheduledJobs.topic, note: scheduledJobs.note, startedAt: scheduledJobs.startedAt, status: orders.status, lastWroteAt: conversations.lastCustomerMessageAt })
    .from(scheduledJobs)
    .innerJoin(orders, and(eq(orders.tenantId, scheduledJobs.tenantId), eq(orders.id, scheduledJobs.orderId)))
    .leftJoin(conversations, isOpen)
    .where(and(eq(scheduledJobs.orderId, orderId), isNotNull(scheduledJobs.startedAt)))
    .orderBy(desc(scheduledJobs.startedAt))
    .limit(1);
  if (!job?.startedAt || job.topic !== awaitedOf(job.status)) return null;
  return job.lastWroteAt && job.lastWroteAt > job.startedAt ? null : { note: job.note, startedAt: job.startedAt };
}

// Alat demo: memajukan jadwalnya ke sekarang, supaya tidak perlu ditunggu berjam-jam.
export async function bringFollowUpForward(tx: Tx, orderCode: string, now: Date) {
  const [order] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.code, orderCode));
  if (order) await tx.update(scheduledJobs).set({ runAt: now }).where(and(eq(scheduledJobs.orderId, order.id), isNull(scheduledJobs.startedAt)));
}
