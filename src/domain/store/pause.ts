import { eq } from "drizzle-orm";
import { tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";

// Jeda berlaku untuk seluruh toko. false berarti memang sudah begitu, misalnya tombolnya ditekan dua kali.
export async function pauseStore(tx: Tx, tenantId: string) {
  const changed = await tx.update(tenants).set({ agentPaused: true }).where(eq(tenants.agentPaused, false)).returning({ id: tenants.id });
  if (changed.length > 0) await record(tx, tenantId, "agent.paused", "Pemilik menjeda agen di seluruh toko");
  return changed.length > 0;
}

export async function resumeStore(tx: Tx, tenantId: string) {
  const changed = await tx
    .update(tenants)
    .set({ agentPaused: false, pausedReason: null, resumedAt: new Date() })
    .where(eq(tenants.agentPaused, true))
    .returning({ id: tenants.id });
  if (changed.length > 0) await record(tx, tenantId, "agent.resumed", "Pemilik menyalakan agen lagi");
  return changed.length > 0;
}

const record = (tx: Tx, tenantId: string, action: string, summary: string) =>
  recordAudit(tx, { tenantId, actorType: "owner", action, entityType: "store", entityId: tenantId, summary });
