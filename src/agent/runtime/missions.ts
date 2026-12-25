import { and, eq, inArray } from "drizzle-orm";
import { agentRuns, tenants } from "../../db/schema.ts";
import { withTenant, type Tx } from "../../db/tenant.ts";
import { recordAudit } from "../../domain/audit/record.ts";
import { BusinessError } from "../../domain/errors.ts";
import { missionPrompt } from "../prompts/context.ts";
import { appendStep, type RunRef } from "./history.ts";
import { claimStart } from "./start.ts";

// Misi: perintah pemilik untuk seluruh toko (PRD §5.9). Satu toko mengerjakan satu misi tiap kali, supaya dua perintah
// yang mirip tidak menghubungi orang yang sama dua kali.

// Hanya dipanggil rute yang sudah memeriksa sesinya, tidak pernah oleh tool.
export async function startMission(tenantId: string, goal: string): Promise<RunRef> {
  const outcome = await withTenant(tenantId, (tx) => createMission(tx, tenantId, goal));
  if (outcome instanceof BusinessError) throw outcome; // Di luar transaksinya, karena Jeda dari sekring harus tetap tersimpan.
  return outcome;
}

async function createMission(tx: Tx, tenantId: string, goal: string): Promise<RunRef | BusinessError> {
  // Baris tokonya dikunci, jadi dua perintah yang datang bersamaan, atau perintah dan Jeda, dikerjakan bergantian.
  const [store] = await tx.select({ isPaused: tenants.agentPaused }).from(tenants).for("no key update");
  if (store?.isPaused) return new BusinessError("PAUSED", "Restu sedang dijeda. Nyalakan dulu, lalu kirim lagi perintahnya.");
  const active = await findMission(tx);
  if (active?.goal === goal) return { tenantId, runId: active.id }; // Tombolnya tertekan dua kali.
  if (active) return new BusinessError("MISSION_ACTIVE", BUSY[active.status === "running" ? "running" : "waiting_approval"]);

  const start = await claimStart(tx, tenantId, new Date());
  if ("blownBecause" in start) return new BusinessError("BLOWN", `Sekring putus, jadi Restu berhenti di seluruh toko. ${start.blownBecause}`);
  const mission = { tenantId, triggerType: "owner_mission", scope: "mission", goal } as const;
  const [saved] = await tx.insert(agentRuns).values({ ...mission, ...start }).returning({ id: agentRuns.id });
  if (!saved) throw new Error("Misi tidak tersimpan.");
  const ref = { tenantId, runId: saved.id };
  await appendStep(tx, ref, { type: "user_message", payload: missionPrompt(goal) });
  await recordAudit(tx, { tenantId, actorType: "owner", action: "mission.started", entityType: "run", entityId: saved.id, summary: `Pemilik memberi misi: ${goal}` });
  return ref;
}

const BUSY = {
  running: "Restu masih mengerjakan misi sebelumnya. Tunggu laporannya, lalu kirim perintah baru.",
  waiting_approval: "Misi sebelumnya masih menunggu restumu. Putuskan dulu kartunya, lalu kirim perintah baru.",
};

// Misi yang belum selesai, atau null. isAbandoned berarti tidak ada pekerja yang memegangnya (lihat conversations.ts).
export async function findMission(tx: Tx, now = Date.now()) {
  const isUnfinished = and(eq(agentRuns.scope, "mission"), inArray(agentRuns.status, ["running", "waiting_approval"]));
  const [mission] = await tx.select().from(agentRuns).where(isUnfinished);
  if (!mission) return null;
  return { ...mission, isAbandoned: mission.status === "running" && (mission.lockedUntil?.getTime() ?? 0) < now };
}
