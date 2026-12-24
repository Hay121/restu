import { and, desc, eq } from "drizzle-orm";
import { agentRuns, mandates, orders, payments } from "../../db/schema.ts";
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

// Pemilik menghentikan agennya di tengah jalan. Peristiwanya antre lagi, tetapi tidak tanpa akhir: sesudah tiga kali,
// pemilik yang memutuskan lewat "Coba lagi".
export async function requeueEvent(tx: Tx, { tenantId, orderId, triggerType }: EventRun, { isFreshStart = false } = {}) {
  if (!orderId) throw new Error("Run peristiwa tidak punya pesanan.");
  const isSame = and(eq(agentRuns.orderId, orderId), eq(agentRuns.triggerType, triggerType));
  if (!isFreshStart && (await tx.$count(agentRuns, isSame)) >= MAX_RUNS) return;
  await queueEvent(tx, { tenantId, orderId, trigger: triggerType as EventTrigger });
}

// Peristiwa yang gagal atau waktu restunya habis, selama barang atau uangnya memang belum sampai ke pelanggan.
export async function listStuckEvents(tx: Tx) {
  const latest = await tx
    .selectDistinctOn([agentRuns.orderId], { run: agentRuns, order: orders, payment: payments })
    .from(agentRuns)
    .innerJoin(orders, and(eq(orders.tenantId, agentRuns.tenantId), eq(orders.id, agentRuns.orderId)))
    .innerJoin(payments, and(eq(payments.tenantId, orders.tenantId), eq(payments.orderId, orders.id)))
    .where(eq(agentRuns.scope, "event"))
    .orderBy(agentRuns.orderId, desc(agentRuns.createdAt));
  return latest.filter(({ run, order, payment }) => (run.status === "failed" || run.status === "cancelled") && isOwed(order, payment)).map(({ run }) => run);
}

// Yang dibaca pelanggan bila agennya gagal di tengah jalan. Kalimatnya tetap, dan hanya berisi yang sudah pasti.
export function eventNotice(trigger: string, { code, status }: Pick<typeof orders.$inferSelect, "code" | "status">): string {
  if (status === "cancelled") return `Pembayaran untuk ${code} sudah kami terima, Kak, tetapi pesanannya sudah dibatalkan. Pemilik toko akan mengabari kelanjutannya di sini.`;
  if (trigger === "shipment_event") return `Pengiriman ${code} sedang kami atur ulang, Kak. Nanti kami kabari lagi di sini.`;
  return `Pembayaran untuk ${code} sudah kami terima, Kak. Pesanannya sedang disiapkan.`;
}
