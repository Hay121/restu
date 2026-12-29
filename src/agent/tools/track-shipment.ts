import { z } from "zod";
import { findOrder } from "../../domain/orders/find.ts";
import { findActiveShipment, requireShipment } from "../../domain/shipping/shipment.ts";
import { shippingProvider } from "../../integrations/shipping/index.ts";
import { courierName } from "../../lib/courier.ts";
import { formatAge } from "../../lib/time.ts";
import { saveParcelNews } from "../runtime/parcels.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf } from "./tool.ts";

const STATE = { booked: "menunggu dijemput kurir", in_transit: "sedang dibawa kurir", delivered: "sudah sampai", cancelled: "kurirnya batal" };
const NEWS_SHOWN = 5;

export type Tracking = {
  simulated?: true;
  order_code: string;
  courier: string;
  status: keyof typeof STATE;
  has_waybill: boolean; // Nomornya sendiri tidak diberikan: sistem yang menempelkannya di pesan.
  news: { text: string; when: string }[]; // Yang terbaru lebih dulu.
  note?: string;
};

export const trackShipment = defineTool({
  name: "track_shipment",
  label: "Lacak kiriman",
  description: "Menanyakan ke kurirnya sampai di mana paket satu pesanan yang sudah dikirim. Kurir tidak memberi perkiraan tanggal sampai, jadi jangan menjanjikannya.",
  input: z.object({ reason, order_code: orderCode }),
  risk: "read",
  scopes: ["customer", "event", "mission"],
  source: "kurir",
  async load(tx, { order_code: code }, ctx) {
    const reach = reachOf(ctx);
    const order = await findOrder(tx, code, reach);
    return { order, shipment: await requireShipment(tx, order, reach) };
  },
  // Paket yang sudah sampai tidak punya kabar baru.
  callOut: async ({ facts: { shipment } }) => (shipment.status === "delivered" ? null : shippingProvider(shipment.provider).getStatus(shipment)),
  async run(tx, { facts: { order, shipment: known }, external: news, ctx: { tenantId, serving, isFollowUp, now } }): Promise<Tracking> {
    if (news) await saveParcelNews(tx, { tenantId, shipment: known, news, now, isBeingAnswered: serving !== null && !isFollowUp });
    const shipment = await findActiveShipment(tx, order.id); // null bila kurirnya baru saja batal.
    const isAnnounced = shipment?.announcedAt && shipment.announcedAt.getTime() !== known.announcedAt?.getTime();
    return {
      ...(known.provider === "mock" && { simulated: true }),
      order_code: order.code,
      courier: courierName(known),
      status: shipment?.status ?? "cancelled",
      has_waybill: shipment !== null && shipment.waybill !== null,
      news: (shipment?.tracking ?? []).slice(-NEWS_SHOWN).toReversed().map(({ note, at }) => ({ text: note, when: formatAge(new Date(at), now) })),
      ...(isAnnounced && { note: "Pelanggannya sudah dikabari sistem soal ini, jadi jangan mengirim kabar yang sama." }),
      ...(!shipment && order.status !== "refunded" && { note: "Kurir penggantinya diurus sesudah ini secara terpisah, dan pelanggannya dikabari lagi. Jangan menjanjikan waktunya." }),
    };
  },
  describe: ({ order_code: code }, output) => `Kiriman ${code}${output ? `: ${STATE[output.status]}` : ""}`,
});
