import { expect, it } from "vitest";
import { appendStep } from "@/agent/runtime/history";
import { readTrace } from "@/agent/trace/read";
import { agentRuns } from "@/db/schema";
import { freshStore } from "./agent-helpers";

const { storeId, inStore, say } = freshStore();

type NewRun = Partial<typeof agentRuns.$inferInsert> & Pick<typeof agentRuns.$inferInsert, "triggerType" | "scope">;

// Run yang barisnya ditulis langsung, supaya tampilannya bisa diuji tanpa menjalankan agennya.
const saveRun = (run: NewRun) =>
  inStore(async (tx) => {
    const [saved] = await tx.insert(agentRuns).values({ tenantId: storeId(), goal: "Tujuan uji", mandateVersion: 1, autonomyLevel: "mandat", ...run }).returning();
    if (!saved) throw new Error("Run tidak tersimpan.");
    await appendStep(tx, { tenantId: storeId(), runId: saved.id }, { type: "user_message", payload: { prompt: "Isi untuk model" } });
    return saved;
  });

it("menyebut pemicunya, dan catatan pembukanya mengikuti pemicu itu", async () => {
  const mission = await saveRun({ triggerType: "owner_mission", scope: "mission" });
  const { conversationId } = await say("Halo");
  const chat = await saveRun({ triggerType: "customer_message", scope: "customer", conversationId });
  const [fromOwner, fromCustomer] = await inStore((tx) => Promise.all([readTrace(tx, mission, []), readTrace(tx, chat, [])]));
  expect(fromOwner).toMatchObject({ trigger: "owner_mission", events: [{ kind: "note", text: "Perintah pemilik masuk" }] });
  expect(fromCustomer).toMatchObject({ trigger: "customer_message", events: [{ kind: "note", text: "Pesan pelanggan masuk" }] });
});
