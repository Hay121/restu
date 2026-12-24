import { asc, inArray } from "drizzle-orm";
import { agentRuns } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { readTrace } from "./read.ts";

export type ActiveRun = Awaited<ReturnType<typeof listActiveRuns>>[number];

// Run yang sedang dikerjakan agen, dengan langkah terakhirnya. Yang menunggu restu tidak ikut, karena sudah tampil sebagai kartu.
export async function listActiveRuns(tx: Tx) {
  const runs = await tx.select().from(agentRuns).where(inArray(agentRuns.status, ["queued", "running"])).orderBy(asc(agentRuns.createdAt));
  return Promise.all(
    runs.map(async (run) => {
      const { id, goal, status, events } = await readTrace(tx, run, []);
      return { id, goal, status, lastStep: events.filter((event) => event.kind === "tool").at(-1)?.sentence ?? null };
    }),
  );
}
