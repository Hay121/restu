import { auditLog } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

// INV-10: dipanggil di transaksi yang sama dengan perubahan yang dicatat.
export async function recordAudit(tx: Tx, entry: typeof auditLog.$inferInsert) {
  await tx.insert(auditLog).values(entry);
}
