import { eq } from "drizzle-orm";
import { describe, expect, it, onTestFinished } from "vitest";
import { decideApproval, withdrawApprovals } from "@/agent/approvals/decide";
import type { RunRef } from "@/agent/runtime/history";
import { orders, tenants, trustStats } from "@/db/schema";
import { env } from "@/lib/env";
import { call, freshStore, saveDraft, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { inStore, storeId, startRun, readRun, readApprovals, setMandate, decide } = freshStore();

type Decision = Parameters<typeof decide>[0];
const HOUR_MS = 3_600_000;
const later = () => new Date(Date.now() + HOUR_MS);
const readStats = () => inStore((tx) => tx.select().from(trustStats));

// Satu permintaan diskon sampai kartunya menunggu pemilik. Tiap pelanggan punya satu draf, KTH-1016 dan seterusnya.
async function ask(percent: number, name = "Dimas Aryo") {
  const run = await startRun("Boleh diskon, Kak?", name);
  const code = await openDraft(run, name);
  const llm = script({ calls: [call("apply_discount", { order_code: code, percent })] }, { calls: [send("Siap, Kak.")] });
  await work(run, llm);
  return { run, finish: () => work(run, llm) };
}

async function openDraft(run: RunRef, name: string) {
  const conversationId = (await readRun(run)).conversationId ?? "";
  return inStore(async (tx) => {
    const [draft] = await tx.select({ code: orders.code }).from(orders).where(eq(orders.conversationId, conversationId));
    return draft?.code ?? (await saveDraft(tx, { tenantId: run.tenantId, conversationId, name })).code;
  });
}

// Permintaan yang diputuskan pemilik, lalu diselesaikan agen.
async function settle(percent: number, decision: Decision = { kind: "approve" }) {
  const { finish } = await ask(percent);
  await decide(decision);
  await finish();
}

describe("rentetan persetujuan", () => {
  it("bertambah tiap kali disetujui apa adanya, dan kembali ke nol bila diubah atau ditolak", async () => {
    await settle(20);
    await settle(16);
    expect(await readStats()).toMatchObject([{ patternKey: "discount:15-20", streak: 2, approved: 2, edited: 0, rejected: 0, lastRejectedAt: null }]);

    await settle(20, { kind: "approve", value: 12 });
    expect(await readStats()).toMatchObject([{ patternKey: "discount:15-20", streak: 0, approved: 2, edited: 1, rejected: 0 }]);

    await settle(18);
    await settle(19, { kind: "reject" });
    expect(await readStats()).toMatchObject([{ patternKey: "discount:15-20", streak: 0, approved: 3, edited: 1, rejected: 1, lastRejectedAt: expect.any(Date) }]);
  });

  it.each([
    ["habis waktunya", () => withdrawApprovals(storeId(), later())],
    [
      "ditarik karena tokonya dijeda",
      async () => {
        await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
        await withdrawApprovals(storeId());
      },
    ],
  ])("kartu yang %s tidak dihitung, karena bukan keputusan pemilik", async (_case, withdraw) => {
    await settle(20);
    await ask(20);
    await withdraw();
    expect((await readApprovals()).map(({ status }) => status)).not.toContain("pending");
    expect(await readStats()).toMatchObject([{ streak: 1, approved: 1, edited: 0, rejected: 0 }]);
  });

  it("tombol yang ditekan dua kali dihitung sekali", async () => {
    await ask(20);
    const clicks = await Promise.allSettled([decide({ kind: "approve" }), decide({ kind: "approve" })]);
    expect(clicks.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(await readStats()).toMatchObject([{ streak: 1, approved: 1 }]);
  });

  it("dua kartu yang diputuskan bersamaan sama-sama terhitung", async () => {
    await ask(20);
    await ask(20, "Sari Wulandari");
    const cards = await readApprovals();
    await Promise.all(cards.map(({ id }) => decideApproval({ tenantId: storeId(), approvalId: id }, { kind: "approve", messagesSeen: 0 })));
    expect(cards).toHaveLength(2);
    expect(await readStats()).toMatchObject([{ streak: 2, approved: 2 }]);
  });

  it("restu yang diminta karena tingkat otonominya tidak dihitung, karena menaikkan batas tidak akan mengubahnya", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    await settle(8);
    expect((await readApprovals())[0]).toMatchObject({ status: "approved", ruleId: "OTONOMI-DAMPINGI", patternKey: null });
    expect(await readStats()).toEqual([]);
  });

  it("keputusan yang ditolak server tidak dihitung", async () => {
    await ask(20);
    await owner`update approvals set args = jsonb_set(args, '{percent}', '25') where tenant_id = ${storeId()}`;
    await expect(decide({ kind: "approve" })).rejects.toMatchObject({ code: "BROKEN_SEAL" });
    expect(await readStats()).toEqual([]);
  });

  it("tidak dicatat bila fiturnya dimatikan, dan keputusannya tetap berlaku", async () => {
    turnOff();
    await settle(20);
    expect((await readApprovals())[0]?.status).toBe("approved");
    expect(await readStats()).toEqual([]);
  });
});

function turnOff() {
  const config = env();
  config.FEATURE_TRUST = false;
  onTestFinished(() => void (config.FEATURE_TRUST = true));
}
