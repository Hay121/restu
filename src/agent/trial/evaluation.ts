import { desc, eq } from "drizzle-orm";
import { evalResults } from "../../db/schema.ts";
import { withoutTenant } from "../../db/tenant.ts";

export type Evaluation = { model: string; startedAt: Date; scenarios: number; passed: number; rounds: number };

// Evaluasi dengan AI sungguhan yang terakhir dicatat (evals/). Satu skenario lulus bila lulus di semua putarannya.
export const readLatestEvaluation = (): Promise<Evaluation | null> =>
  withoutTenant(async (tx) => {
    const [latest] = await tx.select({ model: evalResults.model, startedAt: evalResults.startedAt }).from(evalResults).orderBy(desc(evalResults.startedAt)).limit(1);
    if (!latest) return null;
    const rows = await tx.select().from(evalResults).where(eq(evalResults.startedAt, latest.startedAt));
    const scenarios = new Set(rows.map(({ scenarioId }) => scenarioId));
    const failed = new Set(rows.filter(({ problems }) => problems.length > 0).map(({ scenarioId }) => scenarioId));
    return { ...latest, scenarios: scenarios.size, passed: scenarios.size - failed.size, rounds: Math.max(...rows.map(({ round }) => round)) };
  });
