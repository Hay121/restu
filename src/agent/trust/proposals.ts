import { and, desc, eq, inArray } from "drizzle-orm";
import { approvals, trustStats, type ApprovalCard } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { addMinutes, formatStamp } from "../../lib/time.ts";
import { sealOf } from "../approvals/seal.ts";
import type { Mandate } from "../policy/mandate.ts";
import { currentLimit, describeBand, LIMITS, readPatternKey, type LimitName } from "./limits.ts";

const DECISIONS_SHOWN = 5;
const VERDICT = { approved: "disetujui", edited_approved: "diubah lalu disetujui", rejected: "ditolak" } as const;

// Isi usulannya: batas mana, dari berapa, jadi berapa.
type Change = { limit: LimitName; from: number; to: number };
type NewProposal = { tenantId: string; patternKey: string; to: number; streak: number; mandate: Mandate };

// Kartu Restu yang meminta batasnya dinaikkan. Tidak ada yang berubah sebelum pemilik menyetujuinya.
export async function openProposal(tx: Tx, { tenantId, patternKey, to, streak, mandate }: NewProposal): Promise<void> {
  const band = readPatternKey(patternKey);
  const { label, format, risk } = LIMITS[band.limit];
  const change: Change = { limit: band.limit, from: currentLimit(band.limit, mandate), to };
  const title = `Naikkan batas ${label.toLowerCase()} dari ${format(change.from)} jadi ${format(to)}`;
  const card: ApprovalCard = {
    title,
    button: "Naikkan batasnya",
    risk,
    undo: "Bisa kamu turunkan lagi kapan saja di Batas Kuasa.",
    impact: [{ label, before: format(change.from), after: format(to) }],
    evidence: await listLastDecisions(tx, patternKey),
    quote: null,
    form: null,
  };
  const proposal = {
    tenantId,
    kind: "mandate_change" as const,
    runId: null,
    callId: patternKey,
    toolName: "mandate_change", // Bukan tool: tidak terdaftar di registry, jadi agen tidak bisa memanggilnya.
    args: { ...change, reason: `${streak} permintaan ${describeBand(band)} terakhir kamu setujui tanpa ubahan.` },
    card,
    status: "pending" as const,
    finalArgs: null,
  };
  const [saved] = await tx
    .insert(approvals)
    .values({
      ...proposal,
      ruleId: "NAIK-KEPERCAYAAN",
      policyReason: "Batas Kuasa hanya berubah kalau kamu yang menyetujuinya.",
      patternKey,
      seal: sealOf(proposal),
      expiresAt: addMinutes(new Date(), mandate.approval.ttl_minutes),
    })
    .returning({ id: approvals.id });
  await tx.update(trustStats).set({ proposalOpen: true }).where(eq(trustStats.patternKey, patternKey));
  await recordAudit(tx, {
    tenantId,
    actorType: "system",
    action: "approval.requested",
    entityType: "approval",
    entityId: saved?.id ?? "",
    summary: `Minta restu: ${title}`,
  });
}

// Judul kartu ditulis server, jadi buktinya tidak pernah memuat kalimat pelanggan atau model.
async function listLastDecisions(tx: Tx, patternKey: string): Promise<string[]> {
  const isDecided = inArray(approvals.status, ["approved", "edited_approved", "rejected"]);
  const rows = await tx
    .select({ status: approvals.status, card: approvals.card, decidedAt: approvals.decidedAt })
    .from(approvals)
    .where(and(eq(approvals.patternKey, patternKey), eq(approvals.kind, "action"), isDecided))
    .orderBy(desc(approvals.decidedAt))
    .limit(DECISIONS_SHOWN);
  return rows.map(({ status, card, decidedAt }) => `${decidedAt && formatStamp(decidedAt)} ${VERDICT[status as keyof typeof VERDICT]}: ${card.title}`);
}
