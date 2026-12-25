import { and, desc, eq, gte, ne } from "drizzle-orm";
import { agentRuns, mandates, orders, payments, shipments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { openConversation } from "../../domain/conversations/messages.ts";
import { findStartedFollowUp, takeDueFollowUps } from "../../domain/orders/followup.ts";
import { isOwed, markPaid, type Settlement } from "../../domain/payments/bill.ts";
import { addMinutes } from "../../lib/time.ts";
import { parseMandate } from "../policy/mandate.ts";

// Run yang dimulai oleh kejadian, bukan oleh pesan pelanggan (PRD §5.10 alur B). Faktanya disimpan kode lebih dulu; agen
// hanya mengurus lanjutannya. Karena itu pembayaran tetap tercatat walau AI-nya sedang mati.

type EventRun = Pick<typeof agentRuns.$inferSelect, "tenantId" | "triggerType" | "orderId">;
type EventRunLike = Pick<EventRun, "triggerType" | "orderId">;
export type EventTrigger = "payment_event" | "shipment_event" | "schedule";

const MAX_RUNS = 3;
const GOAL: Record<EventTrigger, string> = { payment_event: "Mengurus pembayaran", shipment_event: "Mengurus kiriman", schedule: "Menindaklanjuti" };

// Penyedianya, atau pemiliknya sendiri, sudah memastikan tagihannya dibayar. Pelunasan dan tugas untuk agennya satu transaksi, jadi tidak ada pembayaran
// yang tidak diurus, dan tidak ada yang diurus dua kali. Hasilnya percakapan yang harus dikerjakan agen, atau null bila
// pembayarannya memang sudah tercatat.
export async function settlePayment(tx: Tx, settlement: Settlement): Promise<string | null> {
  const outcome = await markPaid(tx, settlement);
  const { tenantId, orderId } = settlement;
  return outcome && queueEvent(tx, { tenantId, orderId, trigger: "payment_event" });
}

// Tindak lanjut yang waktunya tiba menjadi tugas agen. Yang sudah beres, misalnya karena pesanannya sudah dibayar, dilewati
// tanpa memanggil AI. Hasilnya percakapan yang harus dikerjakan.
export async function startDueFollowups(tx: Tx, { tenantId, now }: { tenantId: string; now: Date }): Promise<string[]> {
  const woken: string[] = [];
  for (const orderId of await takeDueFollowUps(tx, { tenantId, now })) woken.push(await queueEvent(tx, { tenantId, orderId, trigger: "schedule" }));
  return woken;
}

// Antre di percakapan pelanggannya, supaya tidak bertabrakan dengan run yang sedang membalasnya. triggers.ts yang memulainya.
export async function queueEvent(tx: Tx, { tenantId, orderId, trigger }: { tenantId: string; orderId: string; trigger: EventTrigger }): Promise<string> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  const [mandate] = await tx.select().from(mandates);
  if (!order || !mandate) throw new Error("Data peristiwa tidak lengkap.");
  const conversationId = await openConversation(tx, { tenantId, customerId: order.customerId });
  await tx.insert(agentRuns).values({
    tenantId,
    triggerType: trigger,
    scope: "event",
    goal: `${GOAL[trigger]} ${order.code}`,
    conversationId,
    orderId,
    status: "queued",
    mandateVersion: mandate.version,
    autonomyLevel: parseMandate(mandate.settings).autonomy_level,
  });
  return conversationId;
}

// Percakapan yang punya peristiwa antre.
export async function listQueuedConversations(tx: Tx): Promise<string[]> {
  const queued = await tx.selectDistinct({ id: agentRuns.conversationId }).from(agentRuns).where(eq(agentRuns.status, "queued"));
  return queued.flatMap(({ id }) => id ?? []);
}

// Pemilik menghentikan agennya di tengah jalan. Peristiwanya antre lagi, tetapi tidak tanpa akhir: sesudah tiga kali
// berturut-turut, pemilik yang memutuskan lewat "Coba lagi". Untuk pengingat, yang dihitung hanya sejak jadwal ini tiba, karena
// satu pesanan bisa punya tiga jadwal dan kartu yang habis waktu juga menutup run-nya.
export async function requeueEvent(tx: Tx, { tenantId, orderId, triggerType }: EventRun, { isFreshStart = false } = {}) {
  if (!orderId) throw new Error("Run peristiwa tidak punya pesanan.");
  const followUp = triggerType === "schedule" ? await findStartedFollowUp(tx, orderId) : null;
  if (triggerType === "schedule" && !followUp) return; // Tidak ditunggu lagi.
  // Jadwalnya dicatat dengan jam aplikasi dan run-nya dengan jam basis data, jadi selisih semenit masih dihitung sama.
  const since = followUp ? gte(agentRuns.createdAt, addMinutes(followUp.startedAt, -1)) : undefined;
  const isSame = and(eq(agentRuns.orderId, orderId), eq(agentRuns.triggerType, triggerType), since);
  const latest = await tx.select({ status: agentRuns.status }).from(agentRuns).where(isSame).orderBy(desc(agentRuns.createdAt)).limit(MAX_RUNS);
  if (!isFreshStart && latest.length === MAX_RUNS && latest.every(({ status }) => status === "cancelled")) return;
  await queueEvent(tx, { tenantId, orderId, trigger: triggerType as EventTrigger });
}

// Peristiwa yang tidak akan dikerjakan agen sendiri lagi, padahal toko masih berutang sesuatu ke pelanggannya: run-nya gagal,
// waktu restunya habis, atau agennya selesai tanpa memesan kurir. Yang terakhir ini misalnya karena pemilik menunda kurirnya.
export async function listStuckEvents(tx: Tx) {
  const latest = await tx
    .selectDistinctOn([agentRuns.orderId], { run: agentRuns, status: orders.status, payment: payments, shipment: shipments })
    .from(agentRuns)
    .innerJoin(orders, and(eq(orders.tenantId, agentRuns.tenantId), eq(orders.id, agentRuns.orderId)))
    .innerJoin(payments, and(eq(payments.tenantId, orders.tenantId), eq(payments.orderId, orders.id)))
    .leftJoin(shipments, and(eq(shipments.tenantId, orders.tenantId), eq(shipments.orderId, orders.id), ne(shipments.status, "cancelled")))
    .where(eq(agentRuns.scope, "event"))
    .orderBy(agentRuns.orderId, desc(agentRuns.createdAt));
  const stuck: (typeof latest)[number]["run"][] = [];
  for (const { run, ...order } of latest) {
    const hasStopped = run.status === "failed" || run.status === "cancelled";
    if (run.status === "completed" ? order.status === "paid" : hasStopped && (await isEventNeeded(tx, run, order))) stuck.push(run);
  }
  return stuck;
}

// Apakah kejadiannya masih perlu diurus agen, atau sementara itu sudah beres.
export const isEventNeeded = async (tx: Tx, { triggerType, orderId }: EventRunLike, order: Parameters<typeof isOwed>[0]): Promise<boolean> =>
  triggerType === "schedule" ? (await findStartedFollowUp(tx, orderId ?? "")) !== null : isOwed(order);
