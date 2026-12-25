import { desc } from "drizzle-orm";
import { auditLog } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { toCsv } from "../../lib/csv.ts";
import { formatSheetTime } from "../../lib/time.ts";
import { toEntries, type AuditEntry } from "./entry.ts";
import { matchesFilter, type AuditQuery } from "./filter.ts";

// Batas satu berkas, sekitar 2,5 MB. Vercel menolak jawaban di atas 4,5 MB.
export const ROWS_PER_FILE = 10_000;

const ACTOR: Record<AuditEntry["actor"], string> = { agent: "Restu", owner: "Pemilik", customer: "Pelanggan", system: "Sistem" };
const HEADER = ["Nomor", "Waktu (WIB)", "Pelaku", "Direstui", "Aksi", "Tentang", "Ringkasan", "Kode catatan"];

// Isi berkas CSV: semua yang cocok dengan saringannya, terbaru di atas. Kode tiap catatan ikut, jadi berkas yang disimpan
// di tempat lain bisa membuktikan bahwa rantainya tidak pernah ditulis ulang.
export async function exportAudit(tx: Tx, filter: AuditQuery, limit = ROWS_PER_FILE) {
  const rows = await tx.select().from(auditLog).where(matchesFilter(filter)).orderBy(desc(auditLog.chainSeq)).limit(limit);
  const entries = await toEntries(tx, rows);
  return toCsv([
    HEADER,
    ...entries.map(({ seq, createdAt, actor, isApproved, label, orderCode, customerName, summary, hash }) => [
      seq ?? "",
      formatSheetTime(createdAt),
      ACTOR[actor],
      isApproved ? "ya" : "",
      label,
      orderCode ?? customerName ?? "",
      summary,
      hash ?? "",
    ]),
  ]);
}
