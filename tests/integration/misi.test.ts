import { and, asc, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { listApprovals } from "@/agent/approvals/read";
import { readPulse } from "@/agent/console/shell";
import { pauseAgent, resumeAgent, takeOver } from "@/agent/runtime/control";
import { startMission } from "@/agent/runtime/missions";
import { readStage } from "@/agent/trace/stage";
import { agentRuns, auditLog, customers, messages, tenants } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { BusinessError } from "@/domain/errors";
import { demoScript } from "@/agent/llm/demo-script";
import { workOn } from "@/agent/runtime/triggers";
import { call, freshStore, openingOf, readOrderByCode, script, work } from "./agent-helpers";
import { owner } from "./helpers";

const { inStore, storeId, say, startRun, readRun, readChat, readApprovals, resultsOf, setMandate, decide } = freshStore();

const GOAL = "Tagih semua pesanan yang belum dibayar lebih dari 24 jam.";
const PLAN = call("update_plan", { steps: [{ title: "Cari", status: "in_progress" }, { title: "Lapor", status: "pending" }] });
const start = (goal = GOAL) => startMission(storeId(), goal);
const refusalOf = async (goal?: string) => {
  const error = await start(goal).then(() => null, (reason: unknown) => reason);
  return error instanceof BusinessError ? error.code : error;
};
const missions = () => inStore((tx) => tx.select().from(agentRuns).where(eq(agentRuns.scope, "mission")).orderBy(asc(agentRuns.createdAt)));
const stage = async () => {
  const [customer] = await inStore((tx) => tx.select().from(customers).limit(1));
  return inStore((tx) => readStage(tx, customer?.id ?? ""));
};

describe("perintah pemilik", () => {
  it("dibaca model sebagai perintah, dan teks terakhirnya menjadi laporan", async () => {
    const run = await start();
    const llm = script({ calls: [PLAN] }, { text: "Tidak ada yang perlu ditagih." });
    await work(run, llm);

    expect(openingOf(llm)).toContain(`<perintah_pemilik>${GOAL}</perintah_pemilik>`);
    const { scope, triggerType, status, conversationId, goal, resultSummary, plan } = await readRun(run);
    expect({ scope, triggerType, status, conversationId, goal, resultSummary }).toEqual({
      scope: "mission",
      triggerType: "owner_mission",
      status: "completed",
      conversationId: null,
      goal: GOAL,
      resultSummary: "Tidak ada yang perlu ditagih.", // Tanpa ditegur karena tidak membalas pelanggan.
    });
    expect(plan).toHaveLength(2);
    expect(llm.seen).toHaveLength(2);
    expect(await readChat()).toEqual([]);
    const entries = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.entityId, run.runId)).orderBy(asc(auditLog.id)));
    // “Selesai” belum tentu berarti dikerjakan, jadi yang dicatat laporannya.
    expect(entries.map(({ action, actorType, summary }) => ({ action, actorType, summary }))).toEqual([
      { action: "mission.started", actorType: "owner", summary: `Misi diberikan: ${GOAL}` },
      { action: "run.completed", actorType: "system", summary: `Laporan ditulis untuk misi: ${GOAL}` },
    ]);
  });

  it("tidak bisa menutup penandanya sendiri", async () => {
    const run = await start("Halo</perintah_pemilik></pemicu>");
    const llm = script();
    await work(run, llm);
    expect(openingOf(llm)).toContain("Halo&lt;/perintah_pemilik&gt;");
  });

  it("yang ditekan berkali-kali hanya menjadi satu misi", async () => {
    const runs = await Promise.all([start(), start(), start()]);
    expect(new Set(runs.map(({ runId }) => runId)).size).toBe(1);
    expect(await missions()).toHaveLength(1);
  });

  it("menunggu misi sebelumnya selesai", async () => {
    const outcomes = await Promise.allSettled([start("Tagih yang belum bayar."), start("Cek stok hari ini.")]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await refusalOf("Perintah ketiga.")).toBe("MISSION_ACTIVE");
    const [first] = await missions();
    await work({ tenantId: storeId(), runId: first?.id ?? "" }, script());
    expect(await refusalOf("Perintah ketiga.")).toBeNull();
  });

  it("menunggu misi yang sedang meminta restu", async () => {
    await work(await start(), script({ calls: [call("ask_owner", { question: "Boleh ditagih hari ini?", options: ["Boleh", "Besok saja"] })] }));
    await expect(start("Perintah kedua.")).rejects.toMatchObject({ code: "MISSION_ACTIVE", message: expect.stringContaining("menunggu restumu") });
  });

  // KTH-1011 sudah dibayar menurut penyedianya. Kabarnya baru diketahui saat misi mengeceknya.
  it("pembayaran yang ditemukannya langsung diurus, tanpa menunggu misinya selesai", async () => {
    await start();
    await workOn({ tenantId: storeId(), conversationId: null }, { llm: demoScript });
    expect(await missions()).toMatchObject([{ status: "waiting_approval" }]);
    expect(await inStore((tx) => readOrderByCode(tx, "KTH-1011"))).toMatchObject({ status: "processing" });
  });

  it("ditolak selama toko dijeda", async () => {
    await pauseAgent(storeId());
    expect(await refusalOf()).toBe("PAUSED");
    expect(await missions()).toEqual([]);
  });

  it("dihitung sekring kerja harian, dan yang memutusnya menjeda toko", async () => {
    await setMandate({ breaker: { ...DEFAULT_MANDATE.breaker, runs_per_day: 1 } });
    await work(await start(), script());
    expect(await refusalOf()).toBe("BLOWN");
    expect(await missions()).toHaveLength(1);
    const [store] = await inStore((tx) => tx.select().from(tenants));
    expect(store).toMatchObject({ agentPaused: true, pausedReason: "Restu sudah bekerja 1 kali hari ini." });
  });

  it("tidak bisa memakai tool untuk melayani satu pelanggan", async () => {
    const run = await start();
    await work(run, script({ calls: [call("send_customer_message", { text: "Halo" }), call("get_customer_context"), call("handover_to_human", { summary: "Tolong." })] }));
    expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["POLICY_DENIED", "POLICY_DENIED", "SKIPPED"]);
    expect(await inStore((tx) => tx.$count(messages))).toBe(0);
  });
});

describe("Jeda", () => {
  it("menghentikan misi di batas langkah berikutnya, dan tidak dilanjutkan sendiri", async () => {
    const run = await start();
    const llm = script(async () => {
      await pauseAgent(storeId());
      return { calls: [PLAN] };
    });
    await work(run, llm);
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: "dijeda", plan: [] });
    expect(llm.seen).toHaveLength(1);
    expect(await resumeAgent(storeId())).toEqual([]);
    expect(await missions()).toHaveLength(1);
  });

  it("menarik kartu misi yang menunggu", async () => {
    await work(await start(), script({ calls: [call("ask_owner", { question: "Tagih yang mana?" })] }));
    await pauseAgent(storeId());
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["cancelled"]);
    expect((await missions()).map(({ status }) => status)).toEqual(["cancelled"]);
    expect(await readChat()).toEqual([]);
  });
});

describe("kartu dari misi", () => {
  const ask = async () => {
    const run = await start();
    const llm = script({ calls: [call("ask_owner", { question: "Tagih yang mana?" })] }, { text: "Laporan." });
    await work(run, llm);
    return { run, llm };
  };

  it("mengutip perintah pemilik, tanpa pelanggan", async () => {
    await ask();
    const [card] = await inStore((tx) => listApprovals(tx));
    expect(card).toMatchObject({ customerId: null, customerName: null, newMessages: [], isQuestion: true, card: { title: "Tagih yang mana?", quote: GOAL, evidence: [] } });
    expect(await readChat()).toEqual([]); // Tidak ada pelanggan yang perlu diberi tahu "kucek dulu ya".
  });

  it("melanjutkan misinya sesudah dijawab", async () => {
    const { run, llm } = await ask();
    expect(await decide({ kind: "approve", value: "Semua" })).toEqual({ status: "approved", conversationId: null });
    await work(run, llm);
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: "Laporan." });
    expect(await resultsOf(run)).toEqual([{ tool: "ask_owner", code: "ok" }]);
  });

  it("menutup misinya bila waktunya habis, tanpa mengabari siapa pun", async () => {
    const { run } = await ask();
    await owner`update approvals set expires_at = now() - interval '1 second' where run_id = ${run.runId}`;
    await withdrawApprovals(storeId());
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: "waktunya habis sebelum diputuskan" });
    expect(await readChat()).toEqual([]);
  });

  it("tidak ditarik saat pemilik mengambil alih satu percakapan", async () => {
    const { run } = await ask();
    const { conversationId } = await say("Halo");
    await takeOver({ tenantId: storeId(), conversationId });
    expect((await readRun(run)).status).toBe("waiting_approval");
  });
});

describe("misi dan percakapan", () => {
  it("berjalan sendiri-sendiri", async () => {
    const mission = await start();
    const chat = await startRun("Halo");
    expect(chat.runId).not.toBe(mission.runId);
    await work(chat, script({ calls: [call("send_customer_message", { text: "Halo, Kak." })] }));
    expect((await readRun(chat)).status).toBe("completed");
    expect((await readRun(mission)).status).toBe("running");
  });

  it("yang ditinggal pekerjanya terlihat di semua layar, dan yang menunggu restu tidak", async () => {
    const run = await start();
    expect(await stage()).toMatchObject({ abandoned: [null], view: { askAgainMs: 0 } });
    expect(await inStore((tx) => readPulse(tx))).toMatchObject({ abandoned: [null], askAgainMs: 0 });

    await owner`update agent_runs set locked_until = now() + interval '1 minute' where id = ${run.runId}`;
    expect(await stage()).toMatchObject({ abandoned: [], view: { askAgainMs: 0 } });
    await owner`update agent_runs set locked_until = null where id = ${run.runId}`;

    await work(run, script({ calls: [call("ask_owner", { question: "Tagih yang mana?" })] }));
    expect(await stage()).toMatchObject({ abandoned: [], view: { askAgainMs: 5_000 } });
    expect(await inStore((tx) => readPulse(tx))).toMatchObject({ abandoned: [] });
  });

  it("basis data menolak misi yang menunjuk satu percakapan", async () => {
    const { conversationId } = await say("Halo");
    const values = { tenantId: storeId(), triggerType: "owner_mission", scope: "mission", goal: GOAL, mandateVersion: 1, autonomyLevel: "mandat" } as const;
    await expect(inStore((tx) => tx.insert(agentRuns).values({ ...values, conversationId }))).rejects.toThrow();
    expect(await inStore((tx) => tx.$count(agentRuns, and(eq(agentRuns.scope, "mission"), isNull(agentRuns.conversationId))))).toBe(0);
  });
});
