import { mandates, type orders, type shipments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listLatestMessages, readLastActivity, readRecipient, sendAgentMessage } from "../../domain/conversations/messages.ts";
import { trackingLine } from "../../domain/shipping/shipment.ts";
import { parseMandate } from "../policy/mandate.ts";
import { mayMessage, messageRule } from "../policy/rules.ts";

type Notice = { tenantId: string; conversationId: string; runId: string | null; text: string };
type Order = Pick<typeof orders.$inferSelect, "code" | "status"> & { refund: { status: string } | null };
type Shipment = Pick<typeof shipments.$inferSelect, "courier" | "service" | "waybill">;

// Kabar dari sistem dengan kalimat yang tetap, bukan kata-kata model. Tidak dikirim bila percakapannya sedang dilayani
// pemilik, dan bila pesan agen pun harus dibaca pemilik lebih dulu: tidak ada yang keluar tanpa restu. false berarti tidak
// dikirim.
export async function sendNotice(tx: Tx, notice: Notice): Promise<boolean> {
  const { conversationId, text } = notice;
  const { isBlocked, isServedByAgent } = await readRecipient(tx, conversationId);
  const [saved] = await tx.select().from(mandates);
  if (!saved) throw new Error("Batas Kuasa toko tidak ditemukan.");
  const mandate = parseMandate(saved.settings);
  const rule = messageRule({ isBlocked, lastActiveAt: await readLastActivity(tx, conversationId), now: new Date() }, mandate);
  if (!isServedByAgent || !mayMessage(mandate) || rule.kind !== "ALLOW") return false;

  const [latest] = await listLatestMessages(tx, conversationId, 1);
  if (latest?.body === text) return true; // Kalimat yang sama sudah menjadi yang terakhir dibaca pelanggan.
  await sendAgentMessage(tx, { ...notice, actor: "system" });
  return true;
}

const REFUND_NEWS: Record<string, string> = {
  pending: "Dananya sedang kami kembalikan.",
  succeeded: "Dananya sudah kami kembalikan.",
  failed: "Dananya belum berhasil kami kembalikan. Pemilik toko akan mengurusnya dan mengabari Kakak di sini.",
};

// Yang dibaca pelanggan bila agennya gagal atau harus menunggu di tengah jalan. Hanya berisi yang sudah pasti.
export function eventNotice(trigger: string, { code, status, refund }: Order, shipment: Shipment | null): string {
  if (status === "cancelled" && refund) return `Pembayaran untuk ${code} masuk sesudah pesanannya dibatalkan, Kak. ${REFUND_NEWS[refund.status]}`;
  if (status === "cancelled") return `Pembayaran untuk ${code} sudah kami terima, Kak, tetapi pesanannya sudah dibatalkan. Pemilik toko akan mengabari kelanjutannya di sini.`;
  if (trigger === "shipment_event") return shipment ? `Kurir untuk ${code} sudah kami ganti, Kak. ${trackingLine(shipment)}` : `Pengiriman ${code} sedang kami atur ulang, Kak. Nanti kami kabari lagi di sini.`;
  return `Pembayaran untuk ${code} sudah kami terima, Kak. ${shipment ? trackingLine(shipment) : "Pesanannya sedang disiapkan."}`;
}

// Perjalanan paketnya. Tidak perlu AI, karena kalimatnya selalu sama. null berarti tidak ada yang perlu dikabarkan.
export function parcelNotice(code: string, { status, courier, service, waybill }: Shipment & { status: string }, { hasMoved }: { hasMoved: boolean }): string | null {
  if (hasMoved && status === "in_transit") return `Paket ${code} sudah dibawa kurir, Kak.${waybill ? ` Nomor resi: ${waybill}` : ""}`;
  if (hasMoved && status === "delivered") return `Paket ${code} sudah sampai, Kak. Terima kasih sudah belanja di sini!`;
  return hasMoved ? null : `Nomor resi untuk ${code} sudah ada, Kak. ${trackingLine({ courier, service, waybill })}`;
}
