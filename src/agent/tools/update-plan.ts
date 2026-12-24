import { eq } from "drizzle-orm";
import { z } from "zod";
import { agentRuns, PLAN_STATUSES } from "../../db/schema.ts";
import { reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

export const updatePlan = defineTool({
  name: "update_plan",
  label: "Menyusun rencana",
  description:
    "Menulis rencana kerja yang dilihat pemilik toko, 2 sampai 7 langkah. Pakai di awal pekerjaan yang butuh lebih dari dua langkah, " +
    "lalu kirim lagi seluruh rencana saat statusnya berubah. skipped berarti ternyata tidak perlu, failed berarti sudah dicoba dan gagal. " +
    "Gabungkan dengan panggilan tool lain di giliran yang sama.",
  input: z.object({
    reason,
    steps: z
      .array(
        z.object({
          title: z.string().min(1).max(80),
          status: z.enum(PLAN_STATUSES),
        }),
      )
      .min(2)
      .max(7),
  }),
  risk: "meta",
  scopes: ["customer", "event", "mission"],
  source: "basis data",
  async run(tx, { input, ctx }) {
    await tx.update(agentRuns).set({ plan: input.steps }).where(eq(agentRuns.id, ctx.runId));
    return { saved: input.steps.length };
  },
  describe({ steps }) {
    const done = steps.filter(({ status }) => status !== "pending" && status !== "in_progress").length;
    return done === 0 ? `Menyusun rencana ${steps.length} langkah` : `Rencana: ${done} dari ${steps.length} langkah selesai`;
  },
});
