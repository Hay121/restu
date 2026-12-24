import { and, eq, ne } from "drizzle-orm";
import { orders, shipments } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

type Status = (typeof shipments.$inferSelect)["status"];

// Yang bisa terjadi berikutnya pada satu kiriman simulasi. Yang sudah diantar tidak berubah lagi.
export const NEXT_PARCEL_STEPS: Record<Status, Status[]> = { booked: ["in_transit", "cancelled"], in_transit: ["delivered", "cancelled"], delivered: [], cancelled: [] };

// Hanya mengubah catatan di sisi kurirnya, seperti kurir sungguhan yang memindai paketnya. Pesanannya berubah sesudah kurirnya
// ditanya (agent/runtime/parcels.ts). Hasilnya nomor rujukan kirimannya, atau null bila langkah itu tidak mungkin.
export async function moveSimulatedParcel(tx: Tx, { orderCode, step }: { orderCode: string; step: Status }): Promise<string | null> {
  const [parcel] = await tx
    .select({ id: shipments.id, status: shipments.status, providerRef: shipments.providerRef })
    .from(shipments)
    .innerJoin(orders, and(eq(orders.tenantId, shipments.tenantId), eq(orders.id, shipments.orderId)))
    .where(and(eq(orders.code, orderCode), eq(shipments.provider, "mock"), ne(shipments.status, "cancelled")));
  if (!parcel || !NEXT_PARCEL_STEPS[parcel.status].includes(step)) return null;
  await tx.update(shipments).set({ raw: { mock_status: step } }).where(eq(shipments.id, parcel.id));
  return parcel.providerRef;
}
