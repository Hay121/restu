import { auditLog } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import type { AuditAction } from "./actions.ts";

// Rantainya tidak bisa diisi dari sini, karena hanya basis data yang mengisinya.
type NewEntry = Omit<typeof auditLog.$inferInsert, "action" | "chainSeq" | "prevHash" | "hash"> & { action: AuditAction };

// INV-10: dipanggil di transaksi yang sama dengan perubahan yang dicatat.
export async function recordAudit(tx: Tx, entry: NewEntry) {
  await tx.insert(auditLog).values(entry);
}
