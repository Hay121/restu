import { and, asc, eq, lte } from "drizzle-orm";
import { agentRuns, approvals } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { BusinessError } from "../../domain/errors.ts";
import { findTool } from "../tools/registry.ts";
import { isSealed, sealOf, type Approval } from "./seal.ts";

export type OwnerDecision = { kind: "approve" } | { kind: "reject"; note?: string };
type Outcome = Pick<Approval, "status" | "finalArgs"> & { note?: string };

const VERB: Record<Approval["status"], string> = {
  pending: "Menunggu",
  approved: "Disetujui pemilik",
  edited_approved: "Diubah lalu disetujui pemilik",
  rejected: "Ditolak pemilik",
  expired: "Kedaluwarsa",
  cancelled: "Dibatalkan",
};

// Keputusan pemilik. Hanya dipanggil rute yang sudah memeriksa sesinya, tidak pernah oleh tool (INV-09).
// Aksinya tidak dikerjakan di sini: run-nya dibangunkan, lalu memeriksa ulang keadaan sebelum mengerjakannya.
export function decideApproval(ref: { tenantId: string; approvalId: string }, decision: OwnerDecision, now = new Date()) {
  return withTenant(ref.tenantId, async (tx) => {
    const approval = await takePending(tx, ref.approvalId);
    if (!approval) throw new BusinessError("ALREADY_DECIDED", "Kartu ini sudah diputuskan atau dibatalkan.");
    if (approval.expiresAt <= now) return settle(tx, approval, { status: "expired", finalArgs: null });
    if (decision.kind === "reject") return settle(tx, approval, { status: "rejected", finalArgs: null, note: decision.note });

    if (!isSealed(approval) || !findTool(approval.toolName)) {
      throw new BusinessError("BROKEN_SEAL", "Isi kartu ini berubah sejak dibuat, jadi tidak bisa disetujui. Tolak saja kartunya.");
    }
    return settle(tx, approval, { status: "approved", finalArgs: null });
  });
}

// Kartu yang lewat waktunya batal dengan aman. Run-nya dibangunkan supaya agen mengabari pelanggan.
// Satu transaksi untuk tiap kartu, jadi satu kartu yang sedang diputuskan tidak menahan yang lain.
export async function expireApprovals(tenantId: string, now = new Date()) {
  const due = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: approvals.id })
      .from(approvals)
      .where(and(eq(approvals.status, "pending"), lte(approvals.expiresAt, now)))
      .orderBy(asc(approvals.expiresAt)),
  );
  for (const { id } of due) {
    await withTenant(tenantId, async (tx) => {
      const approval = await takePending(tx, id);
      if (approval) await settle(tx, approval, { status: "expired", finalArgs: null });
    });
  }
}

// Run dikunci lebih dulu, baru kartunya dibaca. Dua keputusan yang datang bersamaan jadi bergantian, dan yang kedua
// tidak menemukan run yang menunggu lagi.
async function takePending(tx: Tx, approvalId: string) {
  const [card] = await tx.select({ runId: approvals.runId }).from(approvals).where(eq(approvals.id, approvalId));
  if (!card) return null;
  const waiting = and(eq(agentRuns.id, card.runId), eq(agentRuns.status, "waiting_approval"));
  const [run] = await tx.select({ conversationId: agentRuns.conversationId }).from(agentRuns).where(waiting).for("no key update");
  if (!run?.conversationId) return null;
  const [approval] = await tx.select().from(approvals).where(and(eq(approvals.id, approvalId), eq(approvals.status, "pending")));
  return approval ? { ...approval, conversationId: run.conversationId } : null;
}

async function settle(tx: Tx, approval: Approval & { conversationId: string }, { status, finalArgs, note }: Outcome) {
  const { tenantId, id, runId, conversationId } = approval;
  await tx
    .update(approvals)
    .set({ status, finalArgs, decisionNote: note ?? null, decidedAt: new Date(), seal: sealOf({ ...approval, status, finalArgs }) })
    .where(eq(approvals.id, id));
  await tx.update(agentRuns).set({ status: "running" }).where(eq(agentRuns.id, runId));
  await recordAudit(tx, {
    tenantId,
    actorType: status === "expired" ? "system" : "owner",
    action: `approval.${status}`,
    entityType: "approval",
    entityId: id,
    summary: `${VERB[status]}: ${approval.card.title}`,
    data: note ? { note } : {},
  });
  return { status, conversationId };
}
