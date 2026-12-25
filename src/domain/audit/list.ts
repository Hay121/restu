import { and, count, desc, lt } from "drizzle-orm";
import { auditLog } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { AUDIT_ACTIONS, type AuditAction } from "./actions.ts";
import { toEntries } from "./entry.ts";
import { matchesFilter, type AuditQuery } from "./filter.ts";

const PER_PAGE = 30;

// Satu halaman catatan, terbaru di atas. Halaman dibatasi nomor catatan, bukan hitungan "lewati tiga puluh", jadi catatan
// yang masuk sementara itu tidak menggeser halaman yang sedang dibaca. older: batas halaman berikutnya, atau null.
export async function listAudit(tx: Tx, { before, ...filter }: AuditQuery) {
  const isWanted = matchesFilter(filter);
  const [matched] = await tx.select({ total: count() }).from(auditLog).where(isWanted);
  const rows = await tx
    .select()
    .from(auditLog)
    .where(and(isWanted, before === null ? undefined : lt(auditLog.chainSeq, before)))
    .orderBy(desc(auditLog.chainSeq)) // Yang tanpa nomor paling atas, supaya tidak luput.
    .limit(PER_PAGE + 1);
  const page = rows.slice(0, PER_PAGE);
  return { total: matched?.total ?? 0, entries: await toEntries(tx, page), older: rows.length > PER_PAGE ? (page.at(-1)?.chainSeq ?? null) : null };
}

// Pilihan saringan: aksi yang pernah terjadi di toko ini, ditambah yang sedang dipilih.
export async function listAuditActions(tx: Tx, chosen: AuditAction | null) {
  const found = (await tx.selectDistinct({ action: auditLog.action }).from(auditLog)).map(({ action }) => action);
  return Object.entries(AUDIT_ACTIONS)
    .filter(([action]) => action === chosen || found.includes(action))
    .map(([action, label]) => ({ action, label }));
}
