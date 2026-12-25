import { asc, count, desc, isNotNull, min, sql } from "drizzle-orm";
import { auditLog } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

// changed: isinya tidak cocok dengan kodenya. missing: nomor ini tidak ada. unlinked: tidak menyambung ke catatan sebelumnya.
// unchained: ditulis tanpa rantai.
export type AuditProblem = { kind: "changed" | "missing" | "unlinked" | "unchained"; seq: number; summary: string; createdAt: Date };
export type AuditCheck = Awaited<ReturnType<typeof verifyAudit>>;

// Menghitung ulang seluruh rantai toko ini, lalu menyebut catatan pertama yang tidak cocok. Rumus kodenya sengaja hanya
// ditulis di satu tempat, yaitu internal.audit_hash di basis data.
export async function verifyAudit(tx: Tx) {
  const [all] = await tx.select({ total: count(), since: min(auditLog.createdAt) }).from(auditLog);
  const [last] = await tx.select({ hash: auditLog.hash }).from(auditLog).where(isNotNull(auditLog.chainSeq)).orderBy(desc(auditLog.chainSeq)).limit(1);
  const [problem] = await findProblem(tx);
  return { total: all?.total ?? 0, since: all?.since ?? null, lastHash: last?.hash ?? null, problem: problem ?? null };
}

function findProblem(tx: Tx): Promise<AuditProblem[]> {
  const inOrder = sql`over (order by ${auditLog.chainSeq}, ${auditLog.id})`;
  const chain = tx.$with("chain").as(
    tx
      .select({
        place: sql<number>`row_number() ${inOrder}`.mapWith(Number).as("place"),
        chainSeq: auditLog.chainSeq,
        prevHash: auditLog.prevHash,
        expectedPrevHash: sql<string>`lag(${auditLog.hash}, 1, repeat('0', 64)) ${inOrder}`.as("expected_prev_hash"),
        hash: auditLog.hash,
        expectedHash: sql<string>`internal.audit_hash(${auditLog})`.as("expected_hash"),
        summary: auditLog.summary,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog),
  );
  const kind = sql<AuditProblem["kind"]>`case
    when ${chain.hash} is null then 'unchained'
    when ${chain.chainSeq} is distinct from ${chain.place} then 'missing'
    when ${chain.prevHash} is distinct from ${chain.expectedPrevHash} then 'unlinked'
    when ${chain.hash} is distinct from ${chain.expectedHash} then 'changed'
  end`;
  return tx
    .with(chain)
    .select({ kind, seq: chain.place, summary: chain.summary, createdAt: chain.createdAt })
    .from(chain)
    .where(isNotNull(kind))
    .orderBy(asc(chain.place))
    .limit(1);
}
