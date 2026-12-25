import { and, desc, eq, ne } from "drizzle-orm";
import { agentRuns, mandates, orders, payments, shipments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { openConversation } from "../../domain/conversations/messages.ts";
import { isOwed, markPaid } from "../../domain/payments/bill.ts";
import { parseMandate } from "../policy/mandate.ts";

// Run yang dimulai oleh kejadian, bukan oleh pesan pelanggan (PRD §5.10 alur B). Faktanya disimpan kode lebih dulu; agen
// hanya mengurus lanjutannya. Karena itu pembayaran tetap tercatat walau AI-nya sedang mati.

type EventRun = Pick<typeof agentRuns.$inferSelect, "tenantId" | "triggerType" | "orderId">;
export type EventTrigger = "payment_event" | "shipment_event";

const MAX_RUNS = 3;
const GOAL: Record<EventTrigger, string> = { payment_event: "Mengurus pembayaran", shipment_event: "Mengurus kiriman" };

// Penyedia sudah memastikan tagihannya dibayar. Pelunasan dan tugas untuk agennya satu transaksi, jadi tidak ada pembayaran
// yang tidak diurus, dan tidak ada yang diurus dua kali. Hasilnya percakapan yang harus dikerjakan agen, atau null bila
// pembayarannya memang sudah tercatat.
export async function settlePayment(tx: Tx, { tenantId, orderId, now }: { tenantId: string; orderId: string; now: Date }): Promise<string | null> {
  const outcome = await markPaid(tx, { tenantId, orderId, now });
  return outcome && queueEvent(tx, { tenantId, orderId, trigger: "payment_event" });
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

// Pemilik menghentikan agennya di tengah jalan. Peristiwanya antre lagi, tetapi tidak tanpa akhir: sesudah tiga kali,
// pemilik yang memutuskan lewat "Coba lagi".
export async function requeueEvent(tx: Tx, { tenantId, orderId, triggerType }: EventRun, { isFreshStart = false } = {}) {
  if (!orderId) throw new Error("Run peristiwa tidak punya pesanan.");
  const isSame = and(eq(agentRuns.orderId, orderId), eq(agentRuns.triggerType, triggerType));
  if (!isFreshStart && (await tx.$count(agentRuns, isSame)) >= MAX_RUNS) return;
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
  const isStuck = ({ run, ...order }: (typeof latest)[number]) =>
    run.status === "completed" ? order.status === "paid" : (run.status === "failed" || run.status === "cancelled") && isOwed(order);
  return latest.filter(isStuck).map(({ run }) => run);
}
