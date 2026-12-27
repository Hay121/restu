import { and, eq, ne } from "drizzle-orm";
import { customers } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";

// Pelanggan yang diblokir tidak dilayani agen: pesannya tidak dikerjakan, dan mesin kebijakan menolak semua pesan untuknya.
// Tidak melakukan apa-apa bila memang sudah begitu, misalnya tombolnya ditekan dua kali.
export async function setBlocked(tx: Tx, { tenantId, customerId }: { tenantId: string; customerId: string }, isBlocked: boolean) {
  const [changed] = await tx
    .update(customers)
    .set({ isBlocked })
    .where(and(eq(customers.id, customerId), ne(customers.isBlocked, isBlocked)))
    .returning({ name: customers.displayName });
  if (!changed) return;
  await recordAudit(tx, {
    tenantId,
    actorType: "owner",
    action: isBlocked ? "customer.blocked" : "customer.unblocked",
    entityType: "customer",
    entityId: customerId,
    summary: `${isBlocked ? "Pelanggan diblokir" : "Blokir pelanggan dibuka"}: ${changed.name}`,
  });
}
