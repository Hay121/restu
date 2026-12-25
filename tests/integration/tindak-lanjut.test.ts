import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { pauseAgent, resumeAgent, retry, takeOver } from "@/agent/runtime/control";
import { listConversations } from "@/agent/runtime/conversations";
import { startDueFollowups } from "@/agent/runtime/events";
import type { RunRef } from "@/agent/runtime/history";
import { startMission } from "@/agent/runtime/missions";
import { simulateStep } from "@/agent/runtime/simulate";
import { readStage } from "@/agent/trace/stage";
import { agentRuns, auditLog, conversations, customers, messages, orders, scheduledJobs } from "@/db/schema";
import { readOrder } from "@/domain/orders/detail";
import { listUnfinishedStores } from "@/domain/store/unfinished";
import { addHours, formatWib } from "@/lib/time";
import { call, freshStore, openingOf, readOrderByCode, script, send, work } from "./agent-helpers";

const { inStore, storeId, say, startRun, tryToStart, readRun, readChat, readApprovals, setMandate, decide } = freshStore();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

const FAJAR = "Fajar Nugroho", CODE = "KTH-1014"; // Belum dibayar sejak kemarin.
const NOTE = "Pastikan Fajar sudah membayar.";
const later = (code = CODE, args: object = {}) => ({ calls: [call("schedule_followup", { order_code: code, hours: 5, note: NOTE, ...args })] });

const outcomesOf = async (run: RunRef) =>
  (await readRun(run)).steps.flatMap((step) => (step.type === "tool_result" && step.toolName === "schedule_followup" ? [step.payload] : []));
async function schedule(customer = FAJAR, code = CODE) {
  const run = await startRun("Aku bayar nanti sore ya", customer);
  await work(run, script(later(code), { calls: [send("Siap, Kak.")] }));
  return (await outcomesOf(run))[0];
}
const jobs = () => inStore((tx) => tx.select().from(scheduledJobs).orderBy(asc(scheduledJobs.createdAt)));
const setOrder = (code: string, change: Partial<typeof orders.$inferInsert>) => inStore((tx) => tx.update(orders).set(change).where(eq(orders.code, code)));
const events = () => inStore((tx) => tx.select().from(agentRuns).where(eq(agentRuns.triggerType, "schedule")).orderBy(asc(agentRuns.createdAt)));
const conversationOf = (name: string) =>
  inStore(async (tx) => {
    const [customer] = await tx.select().from(customers).where(eq(customers.displayName, name));
    return (await listConversations(tx)).find(({ customerId }) => customerId === customer?.id);
  });
// Waktunya tiba, tanpa menunggu lima jam.
const due = () => inStore((tx) => startDueFollowups(tx, { tenantId: storeId(), now: addHours(new Date(), 72) }));
async function startDue() {
  const [conversationId = ""] = await due();
  const run = await tryToStart(conversationId);
  if (!run) throw new Error("Run tidak dibuat.");
  return run;
}

describe("menjadwalkan", () => {
  it("tersimpan dan tercatat di pesanannya, tanpa mengirim apa pun", async () => {
    const outcome = await schedule();
    const [job] = await jobs();
    expect(job).toMatchObject({ note: NOTE, topic: "payment", startedAt: null });
    expect(outcome).toEqual({ ok: true, data: { order_code: CODE, due_at: formatWib(job?.runAt ?? new Date(0)) } });
    const [logged] = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.followup_scheduled")));
    expect(logged).toMatchObject({ actorType: "agent", summary: `Tindak lanjut ${CODE} dijadwalkan ${formatWib(job?.runAt ?? new Date(0))}` });
    expect((await readChat()).map(({ body }) => body)).toEqual(["Aku bayar nanti sore ya", "Siap, Kak."]);
    expect((await inStore((tx) => readOrder(tx, CODE)))?.followUp).toEqual({ at: job?.runAt, note: NOTE });
  });

  it("tidak butuh restu di tingkat mana pun, karena hanya catatan untuk agennya sendiri", async () => {
    await setMandate({ autonomy_level: "pantau" });
    await work(await startMission(storeId(), "Periksa lagi besok."), script(later()));
    expect(await readApprovals()).toEqual([]);
    expect(await jobs()).toHaveLength(1);
  });

  it("satu tiap kali, dan paling banyak tiga untuk satu pesanan", async () => {
    for (const time of [1, 2, 3]) {
      expect(await schedule(), `ke-${time}`).toMatchObject({ ok: true });
      expect(await schedule()).toMatchObject({ ok: false, error: { code: "POLICY_DENIED", message: expect.stringContaining("sudah dijadwalkan") } });
      await inStore((tx) => tx.update(scheduledJobs).set({ startedAt: new Date() }).where(isNull(scheduledJobs.startedAt)));
    }
    expect(await schedule()).toMatchObject({ ok: false, error: { code: "POLICY_DENIED", message: expect.stringContaining("3 kali") } });
    expect(await jobs()).toHaveLength(3);
  });

  it.each([
    ["sudah dibayar", "Mbak Intan", "KTH-1015", "POLICY_DENIED"],
    ["sudah sampai", "Dimas Aryo", "KTH-1008", "POLICY_DENIED"],
    ["milik orang lain (INV-06)", "Sari Wulandari", CODE, "UNKNOWN_ORDER"],
  ])("pesanan yang %s tidak bisa ditindaklanjuti", async (_case, customer, code, error) => {
    expect(await schedule(customer, code)).toMatchObject({ ok: false, error: { code: error } });
    expect(await jobs()).toEqual([]);
  });

  it("jadwal yang tidak berlaku lagi tidak tampil, dan memberi tempat untuk yang baru", async () => {
    await schedule();
    await setOrder(CODE, { status: "shipped" }); // Sudah dibayar dan dikirim, jadi sekarang yang ditunggu paketnya.
    expect((await inStore((tx) => readOrder(tx, CODE)))?.followUp).toBeNull();
    expect(await schedule()).toMatchObject({ ok: true });
    expect(await jobs()).toMatchObject([{ topic: "payment", startedAt: expect.any(Date) }, { topic: "shipment", startedAt: null }]);
  });

  it("paket yang masih di jalan boleh", async () => {
    expect(await schedule("Mbak Intan", "KTH-1013")).toMatchObject({ ok: true });
    expect(await jobs()).toMatchObject([{ topic: "shipment" }]);
  });
});

describe("saat waktunya tiba", () => {
  beforeEach(async () => void (await schedule()));

  it("agennya bekerja lagi, dengan catatan yang dulu ia tulis sebagai data", async () => {
    expect(await inStore((tx) => startDueFollowups(tx, { tenantId: storeId(), now: new Date() }))).toEqual([]); // Belum waktunya.
    const run = await startDue();
    const llm = script({ calls: [call("check_payment_status", { order_code: CODE })] }, { calls: [send("Kak, pesanannya masih kami simpan.", { payment_link_for: CODE })] });
    await work(run, llm);
    expect(await readRun(run)).toMatchObject({ triggerType: "schedule", scope: "event", goal: `Menindaklanjuti ${CODE}`, status: "completed" });
    const opening = openingOf(llm);
    expect(opening).toContain('<pemicu jenis="schedule">');
    expect(opening).toContain(`<kejadian>Waktu tindak lanjut ${CODE} sudah tiba. Pesanannya masih menunggu dibayar.</kejadian>`);
    expect(opening).toContain(`<catatan_tindak_lanjut>${NOTE}</catatan_tindak_lanjut>`);
    expect((await readChat()).at(-1)?.body).toContain("masih kami simpan");
    expect(await due()).toEqual([]); // Hanya sekali.
  });

  it("dua penyapu yang datang bersamaan tidak membuat dua run", async () => {
    const woken = await Promise.all([due(), due(), due()]);
    expect(woken.flat()).toHaveLength(1);
    expect(await events()).toHaveLength(1);
  });

  it("yang sementara itu sudah dibayar dilewati tanpa memanggil AI", async () => {
    await setOrder(CODE, { status: "paid" });
    expect(await due()).toEqual([]);
    expect(await events()).toEqual([]);
    expect((await inStore((tx) => readOrder(tx, CODE)))?.followUp).toBeNull();
  });

  it("yang dibayar sesudah antre pun ditutup tanpa memanggil AI", async () => {
    const [conversationId = ""] = await due();
    await setOrder(CODE, { status: "shipped" }); // Sekarang yang ditunggu paketnya, bukan pembayarannya.
    expect(await tryToStart(conversationId)).toBeNull();
    expect(await events()).toMatchObject([{ status: "completed", resultSummary: "Sudah beres sebelum sempat dikerjakan." }]);
  });

  it("agen boleh memutuskan tidak ada yang perlu dikirim, dan pelanggannya tidak dikabari apa pun", async () => {
    const before = await readChat();
    const run = await startDue();
    await work(run, script({ calls: [call("check_payment_status", { order_code: CODE })] }, { text: "Belum dibayar, tetapi baru kemarin diingatkan." }));
    const { status, steps } = await readRun(run);
    expect(status).toBe("completed");
    expect(steps.filter(({ type }) => type === "system")).toEqual([]);
    expect(await readChat()).toEqual(before);
  });

  it("AI yang sedang mati: pelanggan tidak diganggu, dan pemilik bisa mencobanya lagi dengan catatan yang sama", async () => {
    const broken: LlmClient = { generate: () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota")) };
    const before = await readChat();
    const run = await startDue();
    await work(run, broken);
    expect((await readRun(run)).status).toBe("failed");
    expect(await readChat()).toEqual(before);
    const stuck = await conversationOf(FAJAR);
    expect(stuck).toMatchObject({ activity: "stuck", stuckRunId: run.runId });

    const ref = { tenantId: storeId(), conversationId: stuck?.id ?? "" };
    await retry(ref);
    const again = await tryToStart(ref.conversationId);
    const llm = script({ text: "Sudah kuperiksa." });
    await work(again ?? run, llm);
    expect(openingOf(llm)).toContain(NOTE);
    expect(await conversationOf(FAJAR)).toMatchObject({ activity: "idle" });
  });

  describe("pelanggannya sudah lama diam, jadi pengingatnya menunggu restu", () => {
    let reminder: RunRef;
    beforeEach(async () => {
      const longAgo = addHours(new Date(), -30);
      await inStore(async (tx) => {
        await tx.update(messages).set({ createdAt: longAgo });
        await tx.update(conversations).set({ lastCustomerMessageAt: longAgo });
        await tx.update(scheduledJobs).set({ runAt: longAgo });
      });
      const [conversationId = ""] = await inStore((tx) => startDueFollowups(tx, { tenantId: storeId(), now: new Date() }));
      const run = await tryToStart(conversationId);
      if (!run) throw new Error("Run tidak dibuat.");
      reminder = run;
      await work(run, script({ calls: [send("Kak, pesanannya masih kami simpan.", { payment_link_for: CODE })] }));
    });

    it("pelanggannya tidak diberi tahu bahwa ada yang sedang ditunggu", async () => {
      expect((await readRun(reminder)).status).toBe("waiting_approval");
      expect(await readApprovals()).toMatchObject([{ status: "pending", ruleId: "MND-MSG" }]);
      expect((await readChat()).map(({ sender }) => sender).sort()).toEqual(["agent", "customer"]); // Yang dari kemarin saja.
    });

    it("begitu ia menulis sendiri, kartunya ditarik dan yang dijawab pertanyaannya", async () => {
      const { conversationId } = await say("Kak, bisa ganti alamat?", FAJAR);
      await withdrawApprovals(storeId());
      expect(await readApprovals()).toMatchObject([{ status: "cancelled" }]);
      expect(await readRun(reminder)).toMatchObject({ status: "cancelled", error: "pelanggannya menulis lebih dulu" });
      const next = await tryToStart(conversationId);
      expect(await readRun(next ?? reminder)).toMatchObject({ triggerType: "customer_message" });
      expect(await events()).toHaveLength(1); // Pengingatnya tidak antre lagi.
    });

    it("begitu ia membayar, kartunya ditarik dan pembayarannya yang diurus", async () => {
      const [conversationId = ""] = await simulateStep(storeId(), { orderCode: CODE, step: "pay" });
      await withdrawApprovals(storeId());
      expect(await readApprovals()).toMatchObject([{ status: "cancelled" }]);
      expect(await readRun(reminder)).toMatchObject({ status: "cancelled", error: "yang ditunggu sudah terjadi" });
      const next = await tryToStart(conversationId);
      expect(await readRun(next ?? reminder)).toMatchObject({ triggerType: "payment_event", status: "running" });
      expect(await events()).toHaveLength(1); // Pengingatnya tidak antre lagi.
    });

    it("yang disetujui tepat sesudah ia membayar pun tidak terkirim", async () => {
      const before = await readChat();
      await simulateStep(storeId(), { orderCode: CODE, step: "pay" });
      expect(await decide({ kind: "approve", messagesSeen: 0 })).toMatchObject({ status: "cancelled" });
      expect(await readChat()).toEqual(before);
    });

    it("dijeda pemilik: pengingatnya antre lagi, dan dilanjutkan sesudah jedanya dilepas", async () => {
      await pauseAgent(storeId());
      expect((await events()).map(({ status }) => status)).toEqual(["cancelled", "queued"]);
      const [conversationId = ""] = await resumeAgent(storeId());
      expect(await tryToStart(conversationId)).not.toBeNull();
    });

    // Satu pesanan bisa punya tiga jadwal. Yang dihitung hanya percobaan sejak jadwal ini tiba.
    it.each([
      ["kartu dua pengingat sebelumnya habis waktu: antre lagi", -48, 1],
      ["pengingat ini sudah tiga kali dihentikan: menunggu pemiliknya", 0, 0],
    ])("%s", async (_case, hours, queued) => {
      await inStore(async (tx) => {
        const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, reminder.runId));
        if (!run) throw new Error("Run tidak ditemukan.");
        const earlier = { ...run, status: "cancelled" as const, createdAt: addHours(run.createdAt, hours) };
        await tx.insert(agentRuns).values([{ ...earlier, id: randomUUID() }, { ...earlier, id: randomUUID() }]);
      });
      await pauseAgent(storeId());
      expect((await events()).filter((run) => run.status === "queued")).toHaveLength(queued);
    });
  });

  it("menunggu selama percakapannya di tangan pemilik", async () => {
    const { id: conversationId = "" } = (await conversationOf(FAJAR)) ?? {};
    await takeOver({ tenantId: storeId(), conversationId });
    await due();
    expect(await tryToStart(conversationId)).toBeNull();
    expect(await events()).toMatchObject([{ status: "queued" }]);
  });
});

it("penyapu mendatangi toko yang tindak lanjutnya jatuh tempo, kecuali yang sedang dijeda", async () => {
  await schedule();
  const isListed = async () => (await listUnfinishedStores(10_000)).includes(storeId());
  await inStore((tx) => tx.update(orders).set({ expiresAt: addHours(new Date(), 1) }).where(eq(orders.status, "awaiting_payment")));
  expect(await isListed()).toBe(false);
  await inStore((tx) => tx.update(scheduledJobs).set({ runAt: addHours(new Date(), -1) }));
  expect(await isListed()).toBe(true);
  await pauseAgent(storeId());
  expect(await isListed()).toBe(false);
  await resumeAgent(storeId());
  expect(await isListed()).toBe(true);
});

describe("dimainkan dari Panggung", () => {
  const cardOf = (name: string) =>
    inStore(async (tx) => {
      const [customer] = await tx.select().from(customers).where(eq(customers.displayName, name));
      return (await readStage(tx, customer?.id ?? "")).view.orders.find(({ code }) => code === CODE);
    });

  it("kartunya menyebut waktunya, dan tombolnya memajukannya ke sekarang", async () => {
    expect(await cardOf(FAJAR)).toMatchObject({ followUpAt: null, demoSteps: ["pay"] });
    await schedule();
    const [job] = await jobs();
    expect(await cardOf(FAJAR)).toMatchObject({ followUpAt: formatWib(job?.runAt ?? new Date(0)), demoSteps: ["pay", "follow_up"] });

    const [conversationId] = await simulateStep(storeId(), { orderCode: CODE, step: "follow_up" });
    expect(conversationId).toBe((await conversationOf(FAJAR))?.id);
    expect(await cardOf(FAJAR)).toMatchObject({ followUpAt: null, demoSteps: ["pay"] });
  });

  it("hanya untuk pesanan yang punya jadwal", async () => {
    await schedule();
    await expect(simulateStep(storeId(), { orderCode: "KTH-1012", step: "follow_up" })).rejects.toMatchObject({ code: "NOTHING_TO_SIMULATE" });
    const waiting = and(isNull(scheduledJobs.startedAt), eq(scheduledJobs.orderId, (await inStore((tx) => readOrderByCode(tx, CODE))).id));
    expect(await inStore((tx) => tx.$count(scheduledJobs, waiting))).toBe(1);
  });
});
