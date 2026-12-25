import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { decideApproval, withdrawApprovals } from "@/agent/approvals/decide";
import { DEFAULT_ACTIONS } from "@/agent/policy/mandate";
import { handleOpenCalls } from "@/agent/runtime/calls";
import { appendStep, type RunRef } from "@/agent/runtime/history";
import { acquireLock } from "@/agent/runtime/locks";
import { loadState } from "@/agent/runtime/state";
import { findTool } from "@/agent/tools/registry";
import type { Tool } from "@/agent/tools/tool";
import { agentRuns, auditLog, conversations, customers, orders, payments, products, tenants } from "@/db/schema";
import { mockPayments } from "@/integrations/payments/mock";
import { call, freshStore, saveDraft, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { inStore, say, startRun, tryToStart, readRun, resultsOf, readChat, readApprovals, setMandate, decide } = freshStore();

const WAITING = "Sebentar ya, Kak. Aku konfirmasi dulu ke pemilik toko.";
const HOUR_MS = 3_600_000;
const { createLink: realCreateLink } = mockPayments; // Diambil sebelum ada yang memata-matainya.
const bill = call("create_payment_link", { order_code: "KTH-1016" });
const reply = { calls: [send("Siap, Kak.")] };

const readBills = () => inStore((tx) => tx.select().from(payments).where(eq(payments.status, "pending")));
const countBills = async () => (await readBills()).length;

// Run yang modelnya menagih draf Rp107.000 pada toko yang batas otomatisnya hanya Rp50.000.
async function askToBill(...turns: Parameters<typeof script>) {
  await setMandate({ order: { auto_max_idr: 50_000 } });
  const run = await startRun("Tagih ya Kak");
  const billsBefore = await countBills();
  await inStore(async (tx) => {
    const [saved] = await tx.select({ id: agentRuns.conversationId }).from(agentRuns).where(eq(agentRuns.id, run.runId));
    await saveDraft(tx, { tenantId: run.tenantId, conversationId: saved?.id ?? "", name: "Sari Wulandari" });
  });
  const createLink = vi.spyOn(mockPayments, "createLink");
  const llm = script(turns[0] ?? { calls: [bill] }, ...(turns.length > 1 ? turns.slice(1) : [reply]));
  await work(run, llm);
  return { run, llm, createLink, newBills: async () => (await countBills()) - billsBefore };
}

describe("saat agen meminta restu", () => {
  it("kartunya tersimpan, pelanggan dikabari, run-nya tidur, dan aksinya belum dikerjakan", async () => {
    const { run, llm, createLink, newBills } = await askToBill();

    expect(await readRun(run)).toMatchObject({ status: "waiting_approval", lockToken: null, lockedUntil: null });
    const [approval, ...others] = await readApprovals();
    expect(others).toEqual([]);
    expect(approval).toMatchObject({
      status: "pending",
      toolName: "create_payment_link",
      ruleId: "MND-ORDER",
      policyReason: "Nilai pesanan Rp107.000 di atas batas otomatis Rp50.000.",
      card: {
        title: "Tagih Rp107.000 untuk pesanan KTH-1016",
        impact: [
          { label: "Barang", after: "1 Kopi Arabika Halimun 200 g" },
          { label: "Kirim ke", after: "Sari Wulandari, Jl. Contoh No. 21, Surabaya 60281" },
          { label: "Kurir", after: "simulasi reguler" },
          { label: "Tagihan", after: "Rp107.000, termasuk ongkir Rp22.000" },
        ],
        quote: "Tagih ya Kak",
        evidence: ["Sari Wulandari: 1 pesanan, total belanja Rp152.000"],
      },
    });
    expect((approval?.expiresAt.getTime() ?? 0) - Date.now()).toBeGreaterThan(29 * 60_000);
    expect((await readChat()).map(({ body }) => body)).toEqual(["Tagih ya Kak", WAITING]);
    expect(await resultsOf(run)).toEqual([]);
    expect(createLink).not.toHaveBeenCalled();
    expect(await newBills()).toBe(0);

    await work(run, llm); // Pekerja lain yang datang selagi menunggu tidak bisa mengerjakan apa pun.
    expect(llm.seen).toHaveLength(1);
    expect(createLink).not.toHaveBeenCalled();
  });

  it.each([
    ["menjeda agen", () => inStore((tx) => tx.update(tenants).set({ agentPaused: true }))],
    ["mengambil alih percakapan", () => inStore((tx) => tx.update(conversations).set({ status: "human" }))],
  ])("tidak ada kartu bila pemilik baru saja %s", async (_case, stop) => {
    const { run } = await askToBill(async () => {
      await stop();
      return { calls: [bill] };
    });
    expect((await readRun(run)).status).toBe("cancelled");
    expect(await readApprovals()).toEqual([]);
    expect(await readChat()).toHaveLength(1);
  });

  it("pelanggan yang diblokir selagi agen bekerja tidak dikirimi pesan apa pun", async () => {
    await askToBill(async () => {
      await inStore((tx) => tx.update(customers).set({ isBlocked: true }));
      return { calls: [bill] };
    });
    expect(await readApprovals()).toHaveLength(1);
    expect(await readChat()).toHaveLength(1);
  });

  // Kalau tidak, proses yang mati tepat sesudahnya menahan run ini 90 detik walau pemilik sudah memutuskan.
  it("kunci run dilepas bersama kartunya, bukan menunggu pekerjanya selesai", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await startRun("Halimun 1");
    const lock = await acquireLock(run);
    if (!lock) throw new Error("Kuncinya tidak didapat.");
    const draft = { id: "panggilan-1", ...call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] }) };
    const payload = { text: "", toolCalls: [draft], usage: { inputTokens: 0, outputTokens: 0 }, model: "uji" };
    await inStore((tx) => appendStep(tx, run, { type: "model", payload, providerRaw: null, durationMs: 0 }));

    expect(await handleOpenCalls(lock, await loadState(run))).toBe(true);
    expect(await readRun(run)).toMatchObject({ status: "waiting_approval", lockToken: null, lockedUntil: null });
  });

  it("tidak ada kartu bila Jeda ditekan tepat sesudah keadaannya dibaca", async () => {
    const tool = findTool("create_payment_link") as Required<Tool>;
    const { load } = tool;
    vi.spyOn(tool, "load").mockImplementationOnce(async (...args) => {
      const facts = await load(...args);
      await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
      return facts;
    });
    const { run } = await askToBill();
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: "toko dijeda pemilik" });
    expect(await readApprovals()).toEqual([]);
  });

  it("dua kartu berturut-turut hanya sekali dikabarkan, dan tidak sama sekali pada tingkat Pantau", async () => {
    const draft = call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] });
    await setMandate({ autonomy_level: "dampingi" });
    const run = await startRun("Halimun 1");
    const llm = script({ calls: [draft] }, { calls: [draft] }, reply);
    await work(run, llm);
    await decide({ kind: "approve" });
    await work(run, llm);
    expect(await readApprovals()).toHaveLength(2);
    expect((await readChat()).map(({ body }) => body)).toEqual(["Halimun 1", WAITING]);

    await setMandate({ autonomy_level: "pantau" });
    const watched = await startRun("Halimun 1 juga", "Yoga Pratama");
    await work(watched, script({ calls: [draft] }));
    expect((await readRun(watched)).status).toBe("waiting_approval");
    expect((await readChat()).filter(({ body }) => body === WAITING)).toHaveLength(1);
  });
});

describe("lewat mana pemilik memutuskan", () => {
  it.each([
    ["web", undefined, "Disetujui pemilik: Tagih Rp107.000 untuk pesanan KTH-1016"],
    ["telegram", "telegram" as const, "Disetujui pemilik lewat Telegram: Tagih Rp107.000 untuk pesanan KTH-1016"],
  ])("%s, tercatat di kartunya dan di audit", async (recorded, via, summary) => {
    const { run } = await askToBill();
    const [asked] = await readApprovals();
    await decideApproval({ tenantId: run.tenantId, approvalId: asked?.id ?? "", via }, { kind: "approve", messagesSeen: 0 });
    expect(await readApprovals()).toMatchObject([{ status: "approved", decidedVia: recorded }]);
    expect(await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "approval.approved")))).toMatchObject([{ actorType: "owner", summary }]);
  });

  it("kosong bila waktunya yang habis, bukan pemilik yang memutuskan", async () => {
    const { run } = await askToBill();
    const [asked] = await readApprovals();
    await decideApproval({ tenantId: run.tenantId, approvalId: asked?.id ?? "", via: "telegram" }, { kind: "reject" }, new Date(Date.now() + HOUR_MS));
    expect(await readApprovals()).toMatchObject([{ status: "expired", decidedVia: null }]);
  });
});

describe("kartu yang lewat waktunya", () => {
  const later = () => new Date(Date.now() + HOUR_MS);

  it.each([
    ["ditekan sesudah waktunya habis", () => decide({ kind: "approve" }, later())],
    ["ditandai penyapu", (run: RunRef) => withdrawApprovals(run.tenantId, later())],
  ])("batal dengan aman (%s): pelanggan dikabari, run-nya ditutup, dan model tidak ditanya lagi", async (_case, expire) => {
    const { run, llm, createLink } = await askToBill();
    await withdrawApprovals(run.tenantId); // Belum waktunya, jadi tidak ada yang berubah.
    expect((await readApprovals())[0]?.status).toBe("pending");

    await expire(run);
    expect((await readApprovals())[0]?.status).toBe("expired");
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: "waktu restu habis", finishedAt: expect.any(Date) });
    expect((await readChat()).at(-1)).toMatchObject({ sender: "system", body: expect.stringContaining("belum ada yang berubah") });
    const audit = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "approval.expired")));
    expect(audit).toMatchObject([{ actorType: "system" }]); // Bukan keputusan pemilik.

    await work(run, llm);
    expect(llm.seen).toHaveLength(1);
    expect(createLink).not.toHaveBeenCalled();
  });

  it("pesan yang datang selama menunggu dijawab run baru", async () => {
    const { run } = await askToBill();
    const { conversationId } = await say("Sekalian tambah keripik ya");
    expect((await tryToStart(conversationId))?.runId).toBe(run.runId); // Masih menunggu, jadi tidak ada run kedua.
    await withdrawApprovals(run.tenantId, later());
    const next = await tryToStart(conversationId);
    expect(next?.runId).not.toBe(run.runId);
    expect(JSON.stringify((await readRun(next as RunRef)).steps[0])).toContain("Sekalian tambah keripik ya");
  });

  // Kalau permintaan maafnya juga perlu restu, kartunya bisa beranak tanpa henti.
  it.each([
    ["di tingkat Pantau", { autonomy_level: "pantau" }],
    ["bila pemilik ingin membaca setiap pesan dulu", { actions: { ...DEFAULT_ACTIONS, send_customer_message: "ask" } }],
  ] as const)("%s selesai begitu saja, tanpa pesan dan tanpa kartu baru", async (_case, change) => {
    await setMandate(change);
    const run = await startRun("Halimun ada?");
    const llm = script({ calls: [send("Ada, Kak.")] });
    await work(run, llm);
    await withdrawApprovals(run.tenantId, later());
    await work(run, llm);
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["expired"]);
    expect(await readChat()).toHaveLength(1);
  });
});

describe("pada tingkat Pantau", () => {
  it("pesan yang disetujui dihitung sebagai balasan, jadi agen tidak diingatkan lagi", async () => {
    await setMandate({ autonomy_level: "pantau" });
    const run = await startRun("Halimun ada?");
    const llm = script({ calls: [send("Ada, Kak.")] });
    await work(run, llm);
    expect((await readApprovals())[0]?.card).toMatchObject({ button: "Kirim pesan ini", impact: [{ label: "Isi pesan", after: "Ada, Kak." }] });
    await decide({ kind: "approve" });
    await work(run, llm);
    expect((await readRun(run)).status).toBe("completed");
    expect((await readChat()).map(({ body }) => body)).toEqual(["Halimun ada?", "Ada, Kak."]);
    expect(llm.seen).toHaveLength(2);
    const [card] = await readApprovals();
    const sent = await inStore((tx) => tx.select({ data: auditLog.data }).from(auditLog).where(eq(auditLog.action, "message.sent")));
    expect(sent).toEqual([{ data: { approval_id: card?.id } }]);
  });

  it("pesan yang memuat nominal karangan dikembalikan ke model, bukan ditanyakan ke pemilik", async () => {
    await setMandate({ autonomy_level: "pantau" });
    const run = await startRun("Halimun berapa?");
    await work(run, script({ calls: [send("Rp10.000 saja, Kak.")] }));
    expect(await resultsOf(run)).toEqual([{ tool: "send_customer_message", code: "POLICY_DENIED" }]);
    expect(await readApprovals()).toEqual([]);
  });

  it("run yang gagal tidak mengirim pesan maaf tanpa restu", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await setMandate({ autonomy_level: "pantau" });
    const run = await startRun("Halo");
    await work(run, { generate: () => Promise.reject(new Error("rusak")) });
    expect((await readRun(run)).status).toBe("failed");
    expect(await readChat()).toHaveLength(1);
  });
});

describe("sesudah pemilik memutuskan", () => {
  it("disetujui: dikerjakan tepat sekali walau tombolnya ditekan dua kali dan dua pekerja datang", async () => {
    const { run, llm, createLink, newBills } = await askToBill();
    const clicks = await Promise.allSettled([decide({ kind: "approve" }), decide({ kind: "approve" })]);
    expect(clicks.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    await expect(decide({ kind: "reject" })).rejects.toMatchObject({ code: "ALREADY_DECIDED" });
    await Promise.all([work(run, llm), work(run, llm)]);

    expect(createLink).toHaveBeenCalledTimes(1);
    expect(await newBills()).toBe(1);
    expect(await resultsOf(run)).toEqual([
      { tool: "create_payment_link", code: "ok" },
      { tool: "send_customer_message", code: "ok" },
    ]);
    expect((await readRun(run)).status).toBe("completed");
    const audit = await inStore((tx) => tx.select({ action: auditLog.action, actor: auditLog.actorType }).from(auditLog));
    expect(audit).toEqual(
      expect.arrayContaining([
        { action: "approval.requested", actor: "agent" },
        { action: "approval.approved", actor: "owner" },
      ]),
    );
  });

  it("ditolak: tidak dikerjakan, model membaca catatannya, dan permintaan yang sama tidak ditanyakan lagi", async () => {
    const again = { ...bill, args: { ...bill.args, reason: "Coba sekali lagi." } };
    const { run, llm, createLink } = await askToBill({ calls: [bill] }, { calls: [again] }, reply);
    await decide({ kind: "reject", note: "Tunggu stok baru" });
    await work(run, llm);

    expect(JSON.stringify(llm.seen[1])).toContain("Tunggu stok baru");
    expect(await resultsOf(run)).toEqual([
      { tool: "create_payment_link", code: "REJECTED_BY_OWNER" },
      { tool: "create_payment_link", code: "REJECTED_BY_OWNER" },
      { tool: "send_customer_message", code: "ok" },
    ]);
    expect(await readApprovals()).toHaveLength(1);
    expect(createLink).not.toHaveBeenCalled();
    expect((await readRun(run)).status).toBe("completed");
  });

  it("ditolak tanpa catatan juga tidak dikerjakan", async () => {
    const { run, llm, createLink } = await askToBill();
    await decide({ kind: "reject" });
    await work(run, llm);
    expect((await resultsOf(run))[0]).toEqual({ tool: "create_payment_link", code: "REJECTED_BY_OWNER" });
    expect(createLink).not.toHaveBeenCalled();
  });

  it("kartu yang sudah diputuskan tidak bisa diputuskan lagi selagi run-nya menunggu kartu berikutnya", async () => {
    const draft = (qty: number) => ({ calls: [call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty }] })] });
    await setMandate({ autonomy_level: "dampingi" });
    const run = await startRun("Halimun 1, eh 2");
    const llm = script(draft(1), draft(2), reply);
    await work(run, llm);
    const [first] = await readApprovals();
    await decide({ kind: "approve" });
    await work(run, llm);

    const again = decideApproval({ tenantId: run.tenantId, approvalId: first?.id ?? "" }, { kind: "reject" });
    await expect(again).rejects.toMatchObject({ code: "ALREADY_DECIDED" });
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["pending", "approved"]);
    expect((await readRun(run)).status).toBe("waiting_approval");
  });

  // Balasan yang dikirim sebelum pemilik memutuskan tidak menyebut keputusannya.
  it("pelanggan tetap dikabari walau agen sudah menjanjikan jawaban sebelum bertanya ke pemilik", async () => {
    const { run, llm } = await askToBill({ calls: [send("Siap Kak, kucek dulu ya.")] }, { calls: [bill] }, { text: "Pemilik menolak." }, reply);
    await decide({ kind: "reject" });
    await work(run, llm);
    expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent", "system", "agent"]);
    expect((await readRun(run)).status).toBe("completed");
  });

  // INV-09: keputusan hanya lewat decideApproval. Baris yang diubah langsung tidak punya segel yang benar.
  it.each([
    ["statusnya diganti menjadi disetujui", "status = 'approved', decided_at = now()"],
    ["statusnya diganti menjadi diubah lalu disetujui", "status = 'edited_approved', decided_at = now(), final_args = args"],
    ["argumennya ditukar", `args = jsonb_set(args, '{order_code}', '"KTH-1007"')`],
    ["belum diputuskan sama sekali", "status = status"],
  ])("tidak dikerjakan bila di basis data %s tanpa lewat server", async (_case, change) => {
    const { run, llm, createLink, newBills } = await askToBill();
    await owner.unsafe(`update approvals set ${change} where tenant_id = '${run.tenantId}'`);
    await owner`update agent_runs set status = 'running' where id = ${run.runId}`;
    await work(run, llm);

    expect((await resultsOf(run))[0]).toEqual({ tool: "create_payment_link", code: "NOT_APPROVED" });
    expect(createLink).not.toHaveBeenCalled();
    expect(await newBills()).toBe(0);
  });

  it("yang dikerjakan argumen di kartunya, bukan yang tertulis di langkah model", async () => {
    const { run, llm, createLink } = await askToBill();
    await owner`update agent_steps set payload = jsonb_set(payload, '{toolCalls,0,args,order_code}', '"KTH-1007"') where run_id = ${run.runId} and type = 'model'`;
    await decide({ kind: "approve" });
    await work(run, llm);
    expect(createLink.mock.calls.map(([request]) => request.orderCode)).toEqual(["KTH-1016"]);
  });

  it("kartu yang run-nya sudah tidak menunggu tidak bisa diputuskan", async () => {
    const { run } = await askToBill();
    await owner`update agent_runs set status = 'cancelled' where id = ${run.runId}`;
    await expect(decide({ kind: "approve" })).rejects.toMatchObject({ code: "ALREADY_DECIDED" });
  });

  it("tidak bisa disetujui bila isi kartunya sudah diubah di basis data, tetapi masih bisa ditolak", async () => {
    const { run } = await askToBill();
    await owner`update approvals set card = jsonb_set(card, '{title}', '"Tagih Rp1.000"') where tenant_id = ${run.tenantId}`;
    await expect(decide({ kind: "approve" })).rejects.toMatchObject({ code: "BROKEN_SEAL" });
    expect((await readRun(run)).status).toBe("waiting_approval");
    await decide({ kind: "reject" });
    expect((await readApprovals())[0]?.status).toBe("rejected");
  });

  it.each([
    ["totalnya berubah", { subtotalIdr: 170_000, totalIdr: 192_000 }],
    ["pesanannya dibatalkan", { status: "cancelled" as const }],
  ])("tidak dikerjakan bila %s selama menunggu", async (_case, change) => {
    const { run, llm, createLink } = await askToBill();
    await inStore((tx) => tx.update(orders).set(change).where(eq(orders.code, "KTH-1016")));
    await decide({ kind: "approve" });
    await work(run, llm);
    expect((await resultsOf(run))[0]).toEqual({ tool: "create_payment_link", code: "STALE" });
    expect(createLink).not.toHaveBeenCalled();
  });

  it("draf yang stoknya kurang dikembalikan ke model, bukan ditanyakan ke pemilik", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await startRun("Gayo 10");
    await work(run, script({ calls: [call("upsert_draft_order", { items: [{ sku: "KTH-GYO-200", qty: 10 }] })] }));
    expect(await resultsOf(run)).toEqual([{ tool: "upsert_draft_order", code: "OUT_OF_STOCK" }]);
    expect(await readApprovals()).toEqual([]);
  });

  it("draf yang stoknya habis selama menunggu tidak disimpan, dan model tahu sebabnya", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await startRun("Gayo 3");
    const llm = script({ calls: [call("upsert_draft_order", { items: [{ sku: "KTH-GYO-200", qty: 3 }] })] }, reply);
    await work(run, llm);
    await inStore((tx) => tx.update(products).set({ stock: 2 }).where(eq(products.sku, "KTH-GYO-200")));
    await decide({ kind: "approve" });
    await work(run, llm);
    expect((await resultsOf(run))[0]).toEqual({ tool: "upsert_draft_order", code: "STALE" });
    expect(JSON.stringify(llm.seen[1]?.messages.at(-1))).toContain("Kopi Arabika Gayo 200 g");
  });

  it("aksi yang ditulis model sebelum keputusan itu disusun ulang, dan pesan susulan pelanggan dibaca lebih dulu", async () => {
    const early = send("Totalnya Rp107.000, Kak.", { payment_link_for: "KTH-1016" });
    const { run, llm } = await askToBill({ calls: [bill, early] }, reply);
    await say("Masih lama, Kak?");
    await decide({ kind: "approve" });
    await work(run, llm);

    expect(await resultsOf(run)).toEqual([
      { tool: "create_payment_link", code: "ok" },
      { tool: "send_customer_message", code: "SKIPPED" },
      { tool: "send_customer_message", code: "ok" },
    ]);
    expect(llm.seen[1]?.messages.map(({ role }) => role)).toEqual(["user", "model", "tool", "user"]);
    expect(JSON.stringify(llm.seen[1]?.messages.at(-1))).toContain("Masih lama, Kak?");
  });

  it("proses yang mati saat mengerjakannya dilanjutkan pekerja lain, dengan kunci yang sama ke penyedia", async () => {
    const { run, llm, createLink, newBills } = await askToBill();
    await decide({ kind: "approve" });
    let wakeUp = () => {};
    const death = new Promise<void>((died) => {
      createLink.mockImplementationOnce(async (request) => {
        died();
        await new Promise<void>((resolve) => (wakeUp = resolve));
        return realCreateLink(request);
      });
    });
    const zombie = work(run, llm);
    await Promise.race([death, zombie]);
    await owner`update agent_runs set locked_until = now() - interval '1 second' where id = ${run.runId}`;
    await work(run, llm);
    wakeUp();
    await zombie;

    const keys = createLink.mock.calls.map(([request]) => request.idemKey);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
    expect(await newBills()).toBe(1);
    expect((await readRun(run)).status).toBe("completed");
  });

  it("penyedia yang gagal tidak dicoba lagi diam-diam: satu restu untuk satu percobaan", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, llm, createLink, newBills } = await askToBill({ calls: [bill] }, { calls: [bill] });
    createLink.mockRejectedValueOnce(new Error("penyedia sibuk"));
    await decide({ kind: "approve" });
    await work(run, llm);

    expect(await resultsOf(run)).toEqual([{ tool: "create_payment_link", code: "TOOL_ERROR" }]);
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["pending", "approved"]);
    expect(createLink).toHaveBeenCalledTimes(1);
    expect(await newBills()).toBe(0);
  });

  it("toko lain tidak bisa memutuskannya", async () => {
    const { run } = await askToBill();
    const [approval] = await readApprovals();
    const other = { tenantId: "00000000-0000-4000-8000-000000000000", approvalId: approval?.id ?? "" };
    await expect(decideApproval(other, { kind: "approve", messagesSeen: 0 })).rejects.toMatchObject({ code: "ALREADY_DECIDED" });
    expect((await readRun(run)).status).toBe("waiting_approval");
  });
});
