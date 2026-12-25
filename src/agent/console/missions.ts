import { desc, eq } from "drizzle-orm";
import { agentRuns } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listActiveRuns } from "../trace/runs.ts";

const MISSIONS_SHOWN = 20;

export type Mission = Awaited<ReturnType<typeof listMissions>>[number];

// Perintah pemilik, terbaru di atas. Yang belum selesai paling banyak satu (agent_runs_one_mission), jadi selalu yang teratas.
export async function listMissions(tx: Tx) {
  const runs = await tx.select().from(agentRuns).where(eq(agentRuns.scope, "mission")).orderBy(desc(agentRuns.createdAt)).limit(MISSIONS_SHOWN);
  const active = await listActiveRuns(tx);
  return runs.map(({ id, goal, status, plan, resultSummary, error, createdAt, startedAt, finishedAt }) => ({
    id,
    goal,
    status,
    plan,
    report: resultSummary,
    error,
    lastStep: active.find((run) => run.id === id)?.lastStep ?? null,
    createdAt,
    startedAt,
    finishedAt,
  }));
}
