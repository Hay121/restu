import { desc, notInArray } from "drizzle-orm";
import { auditLog } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { toEntries, type AuditEntry } from "./entry.ts";

const SHOWN = 8;
// Selesainya sebuah run sudah terlihat dari balasan atau pesanan yang dihasilkannya.
const SKIPPED = ["run.completed"];

export type Activity = Omit<AuditEntry, "seq" | "hash" | "label">;

// Yang terakhir terjadi di toko, dibaca dari audit.
export async function listActivity(tx: Tx): Promise<Activity[]> {
  return toEntries(tx, await tx.select().from(auditLog).where(notInArray(auditLog.action, SKIPPED)).orderBy(desc(auditLog.id)).limit(SHOWN));
}
