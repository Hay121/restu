import { withTenant, type Tx } from "../../db/tenant.ts";
import { openConversation } from "../../domain/conversations/messages.ts";
import { markAnnounced, moveShipment, type Shipment } from "../../domain/shipping/shipment.ts";
import { shippingProvider } from "../../integrations/shipping/index.ts";
import type { ParcelState } from "../../integrations/shipping/provider.ts";
import { queueEvent } from "./events.ts";
import { parcelNotice, sendNotice } from "./notice.ts";

// Menanyakan satu kiriman ke kurirnya, lalu menyimpan kabarnya. Hasilnya percakapan yang harus dilanjutkan agen.
export async function settleParcel(tenantId: string, booked: Shipment, now = new Date()): Promise<string | null> {
  const news = await shippingProvider(booked.provider).getStatus(booked);
  return withTenant(tenantId, (tx) => saveParcelNews(tx, { tenantId, shipment: booked, news, now, isBeingAnswered: false }));
}

type ParcelNews = { tenantId: string; shipment: Shipment; news: ParcelState; now: Date; isBeingAnswered: boolean };

// Pelanggan dikabari dengan kalimat tetap, kecuali bila agen memang sedang menjawabnya. Agen baru dipanggil bila kurirnya
// batal, karena di situ ada yang harus diputuskan.
export async function saveParcelNews(tx: Tx, { tenantId, isBeingAnswered, ...found }: ParcelNews): Promise<string | null> {
  const moved = await moveShipment(tx, { tenantId, ...found });
  if (!moved) return null;
  const { order, shipment, hasMoved } = moved;
  if (shipment.status === "cancelled") {
    return order.status === "refunded" ? null : queueEvent(tx, { tenantId, orderId: order.id, trigger: "shipment_event" });
  }
  const text = isBeingAnswered ? null : parcelNotice(order.code, shipment, { hasMoved });
  if (!text) return null;
  const conversationId = await openConversation(tx, { tenantId, customerId: order.customerId });
  if (await sendNotice(tx, { tenantId, conversationId, runId: null, text })) await markAnnounced(tx, shipment.id);
  return null;
}
