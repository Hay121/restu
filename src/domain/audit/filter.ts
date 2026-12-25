import { and, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";
import { AUDIT_ACTORS, auditLog } from "../../db/schema.ts";
import { addHours, startOfDate } from "../../lib/time.ts";
import { isAuditAction, type AuditAction } from "./actions.ts";

// Isi alamat halaman Audit. Yang tidak terbaca dianggap tidak diisi, karena alamatnya bisa diketik siapa saja.
const address = z.object({
  pelaku: z.enum(AUDIT_ACTORS).nullable().catch(null),
  aksi: z.custom<AuditAction>(isAuditAction).nullable().catch(null),
  dari: z.iso.date().nullable().catch(null),
  sampai: z.iso.date().nullable().catch(null),
  sebelum: z.coerce.number().int().positive().nullable().catch(null),
});

// from dan until: tanggal WIB, keduanya ikut. before: hanya catatan bernomor lebih kecil, untuk halaman berikutnya.
export type AuditQuery = ReturnType<typeof readAuditQuery>;
export function readAuditQuery(params: Record<string, string | string[] | undefined>) {
  const { pelaku, aksi, dari, sampai, sebelum } = address.parse(params);
  return { actor: pelaku, action: aksi, from: dari, until: sampai, before: sebelum };
}

export function auditAddress(path: string, { actor, action, from, until, before }: AuditQuery): string {
  const filled = Object.entries({ pelaku: actor, aksi: action, dari: from, sampai: until, sebelum: before }).flatMap(([name, value]) => (value === null ? [] : [[name, `${value}`]]));
  return filled.length > 0 ? `${path}?${new URLSearchParams(filled)}` : path;
}

// Yang cocok dengan saringannya, di halaman mana pun.
export const matchesFilter = ({ actor, action, from, until }: Omit<AuditQuery, "before">) =>
  and(
    actor ? eq(auditLog.actorType, actor) : undefined,
    action ? eq(auditLog.action, action) : undefined,
    from ? gte(auditLog.createdAt, startOfDate(from)) : undefined,
    until ? lt(auditLog.createdAt, addHours(startOfDate(until), 24)) : undefined,
  );
