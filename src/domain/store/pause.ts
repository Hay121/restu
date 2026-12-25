import { eq, sql } from "drizzle-orm";
import { tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import type { AuditAction } from "../audit/actions.ts";
import { recordAudit } from "../audit/record.ts";

// Jeda berlaku untuk seluruh toko. blownBecause: alasan sekringnya putus, atau null bila pemilik yang menekan tombolnya.
// false berarti memang sudah dijeda, misalnya tombolnya ditekan dua kali.
export async function pauseStore(tx: Tx, tenantId: string, blownBecause: string | null = null) {
  const changed = await tx
    .update(tenants)
    .set({ agentPaused: true, pausedReason: blownBecause })
    .where(eq(tenants.agentPaused, false))
    .returning({ id: tenants.id });
  if (changed.length === 0) return false;
  if (blownBecause) await record(tx, tenantId, "agent.paused", `Sekring putus: ${blownBecause}`, "system");
  else await record(tx, tenantId, "agent.paused", "Pemilik menjeda agen di seluruh toko");
  return true;
}

export async function resumeStore(tx: Tx, tenantId: string) {
  const changed = await tx
    .update(tenants)
    .set({
      agentPaused: false,
      pausedReason: null,
      // Hanya sesudah sekring putus. Jeda biasa tidak mengulang hitungannya.
      resumedAt: sql`case when ${tenants.pausedReason} is null then ${tenants.resumedAt} else now() end`,
    })
    .where(eq(tenants.agentPaused, true))
    .returning({ id: tenants.id });
  if (changed.length > 0) await record(tx, tenantId, "agent.resumed", "Pemilik menyalakan agen lagi");
  return changed.length > 0;
}

const record = (tx: Tx, tenantId: string, action: AuditAction, summary: string, actorType: "owner" | "system" = "owner") =>
  recordAudit(tx, { tenantId, actorType, action, entityType: "store", entityId: tenantId, summary });
