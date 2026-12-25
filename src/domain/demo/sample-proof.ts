import { tenants } from "../../db/schema.ts";
import { withTenant } from "../../db/tenant.ts";
import { addMinutes } from "../../lib/time.ts";
import type { Picture } from "../files/files.ts";
import { listActiveOrders } from "../orders/find.ts";
import { drawProof } from "./proof-image.ts";

// Bukti transfer palsu yang meyakinkan: nominalnya tepat sebesar tagihan pelanggannya. null bila ia tidak punya tagihan yang
// belum dibayar. Pengunjung tidak bisa mengunggah gambarnya sendiri, karena bukti sungguhan memuat data pribadi (ADR 0017).
export async function makeSampleProof(tenantId: string, customerId: string, now = new Date()): Promise<Picture | null> {
  const bill = await withTenant(tenantId, async (tx) => {
    const [store] = await tx.select({ storeName: tenants.name }).from(tenants);
    const unpaid = (await listActiveOrders(tx, customerId)).find(({ status }) => status === "awaiting_payment");
    return store && unpaid && { ...store, amountIdr: unpaid.totalIdr };
  });
  if (!bill) return null;
  const sentAt = addMinutes(now, -7);
  const reference = `CTH${String(now.getTime()).slice(-9)}`;
  const sample = { isProof: true, amountIdr: bill.amountIdr, sentAt: sentAt.toISOString(), reference };
  return { kind: "transfer_proof", name: "bukti-transfer-contoh.png", mime: "image/png", content: await drawProof({ ...bill, sentAt, reference }), meta: { sample } };
}
