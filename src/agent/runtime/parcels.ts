import { withTenant } from "../../db/tenant.ts";
import { openConversation } from "../../domain/conversations/messages.ts";
import { markAnnounced, moveShipment, type Shipment } from "../../domain/shipping/shipment.ts";
import { shippingProvider } from "../../integrations/shipping/index.ts";
import { queueEvent } from "./events.ts";
import { parcelNotice, sendNotice } from "./notice.ts";

// Menanyakan satu kiriman ke kurirnya, menyimpan keadaannya, lalu mengabari pelanggan dengan kalimat tetap. Agen hanya
// dipanggil bila kurirnya batal, karena di situ ada yang harus diputuskan. Hasilnya percakapan yang harus ia lanjutkan.
export async function settleParcel(tenantId: string, booked: Shipment, now = new Date()): Promise<string | null> {
  const news = await shippingProvider(booked.provider).getStatus(booked);
  return withTenant(tenantId, async (tx) => {
    const moved = await moveShipment(tx, { tenantId, shipment: booked, news, now });
    if (!moved) return null;
    const { order, shipment, hasMoved } = moved;
    if (shipment.status === "cancelled") {
      return order.status === "refunded" ? null : queueEvent(tx, { tenantId, orderId: order.id, trigger: "shipment_event" });
    }
    const text = parcelNotice(order.code, shipment, { hasMoved });
    const conversationId = await openConversation(tx, { tenantId, customerId: order.customerId });
    if (text && (await sendNotice(tx, { tenantId, conversationId, runId: null, text }))) await markAnnounced(tx, shipment.id);
    return null;
  });
}
