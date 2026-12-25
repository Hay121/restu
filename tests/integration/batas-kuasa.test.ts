import { setTimeout as sleep } from "node:timers/promises";
import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { saveMandate } from "@/agent/mandate/save";
import { readMandate } from "@/agent/mandate/view";
import { ownerSettingsOf, parseMandate, type OwnerSettings } from "@/agent/policy/mandate";
import { auditLog, mandates, mandateVersions } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { call, freshStore, saveDraft, script, send, work } from "./agent-helpers";

const { inStore, storeId, startRun, readRun, readApprovals, decide } = freshStore();

const bundled = ownerSettingsOf(parseMandate(DEFAULT_MANDATE));
const lowDiscount: OwnerSettings = { ...bundled, discount: { auto_max_pct: 5, hard_max_pct: 30 } };
const store = (settings: OwnerSettings, version = 1) => saveMandate(storeId(), { version, settings });
const view = () => inStore((tx) => readMandate(tx));
const versions = () => inStore((tx) => tx.select().from(mandateVersions).orderBy(asc(mandateVersions.version)));

describe("menyimpan", () => {
  it("membuat versi baru, menyimpan yang lama, dan mencatat apa yang berubah", async () => {
    const breaker = { ...bundled.breaker, runs_per_day: 100 };
    await store({ ...lowDiscount, autonomy_level: "dampingi", actions: { ...bundled.actions, issue_refund: "deny" }, breaker });

    const { version, settings, history } = await view();
    expect(version).toBe(2);
    expect(settings).toMatchObject({ autonomy_level: "dampingi", discount: { auto_max_pct: 5 }, actions: { issue_refund: "deny", apply_discount: "auto" } });
    const changes = ["Tingkat: Mandat jadi Dampingi", "Refund: Otomatis jadi Dilarang", "Diskon otomatis: 10% jadi 5%", "Sekring kerja per hari: 500 kali jadi 100 kali"];
    expect(history).toMatchObject([
      { version: 2, isByOwner: true, changes },
      { version: 1, isByOwner: false, changes: [] },
    ]);
    expect((await versions()).map(({ version: saved, updatedBy }) => [saved, updatedBy])).toEqual([[1, "system"], [2, "owner"]]);
    expect(await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "mandate.updated")))).toMatchObject([
      {
        actorType: "owner",
        entityType: "mandate",
        summary: `Batas Kuasa versi 2. ${changes.join(". ")}.`,
        data: { before: { discount: { auto_max_pct: 10 } }, after: { discount: { auto_max_pct: 5 } } },
      },
    ]);
  });

  it("bagian yang tidak ada di halamannya tidak ikut berubah", async () => {
    await inStore((tx) => tx.update(mandates).set({ settings: { ...DEFAULT_MANDATE, stock: { auto_adjust_max_units: 7 } } }));
    await store(lowDiscount);
    const [saved] = await inStore((tx) => tx.select().from(mandates));
    expect(saved?.settings).toEqual({ ...parseMandate(DEFAULT_MANDATE), ...lowDiscount, stock: { auto_adjust_max_units: 7 } });
  });

  it("ditolak bila halamannya dibuka sebelum perubahan orang lain, dan yang lebih dulu tidak tertimpa", async () => {
    await store(lowDiscount);
    await expect(store({ ...bundled, autonomy_level: "pantau" })).rejects.toMatchObject({ code: "OUTDATED" });
    expect(await view()).toMatchObject({ version: 2, settings: lowDiscount });
  });

  it("dua simpanan yang datang bersamaan: tepat satu yang menang", async () => {
    // Barisnya ditahan sebentar, jadi keduanya pasti sudah datang sebelum salah satunya sempat menulis.
    const { both } = await inStore(async (tx) => {
      await tx.select().from(mandates).for("update");
      const saves = [store(lowDiscount), store({ ...bundled, autonomy_level: "pantau" })];
      await sleep(200);
      return { both: saves };
    });
    const results = await Promise.allSettled(both);
    expect(results.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
    // Yang kalah mendapat penjelasan, bukan galat basis data.
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({ reason: { code: "OUTDATED" } });
    expect(await versions()).toHaveLength(2);
  });

  it("tanpa perubahan tidak membuat versi baru", async () => {
    await expect(store(bundled)).rejects.toMatchObject({ code: "UNCHANGED" });
    expect(await versions()).toHaveLength(1);
  });

  it("tiap bagian yang bisa diubah disebut di riwayatnya", async () => {
    await store({
      autonomy_level: "mandat",
      actions: { ...bundled.actions, send_customer_message: "ask", send_bulk_messages: "deny" },
      discount: { auto_max_pct: 10, hard_max_pct: 25 },
      order: { auto_max_idr: 1_500_000 },
      shipping: { ...bundled.shipping, cost_tolerance_idr: 8_000 },
      refund: { auto_max_idr: 50_000 },
      approval: { ttl_minutes: 10 },
      breaker: { ...bundled.breaker, agent_messages_per_conversation_per_hour: 20, discount_total_per_day_idr: 300_000, refunds_per_day: 2, bulk_recipients_per_day: 20, runs_per_day: 200 },
    });
    expect((await view()).history[0]?.changes).toEqual([
      "Kirim pesan: Otomatis jadi Perlu restu",
      "Kirim pesan massal: Perlu restu jadi Dilarang",
      "Diskon tertinggi: 30% jadi 25%",
      "Tagihan otomatis: Rp2.000.000 jadi Rp1.500.000",
      "Selisih ongkir otomatis: Rp5.000 jadi Rp8.000",
      "Refund otomatis: Rp0 jadi Rp50.000",
      "Masa berlaku kartu: 30 menit jadi 10 menit",
      "Sekring pesan per jam: 30 pesan jadi 20 pesan",
      "Sekring diskon per hari: Rp500.000 jadi Rp300.000",
      "Sekring refund per hari: 5 kali jadi 2 kali",
      "Sekring pesan massal per hari: 100 pesan jadi 20 pesan",
      "Sekring kerja per hari: 500 kali jadi 200 kali",
    ]);
  });

  it("riwayat yang panjang hanya menampilkan sepuluh yang terbaru, dan yang terlama pun tetap menyebut perubahannya", async () => {
    for (let version = 1; version <= 11; version += 1) {
      await store({ ...bundled, discount: { auto_max_pct: version % 2, hard_max_pct: 30 } }, version);
    }
    const { history } = await view();
    expect(history.map(({ version }) => version)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(history.at(-1)?.changes).toEqual(["Diskon otomatis: 1% jadi 0%"]);
  });
});

// Janji di PRD §5.5: perubahan berlaku untuk eksekusi berikutnya, termasuk di run yang sedang berjalan.
describe("berlaku mulai langkah berikutnya", () => {
  const discount = (percent: number) => ({ calls: [call("apply_discount", { order_code: "KTH-1016", percent })] });
  const startWithDraft = async () => {
    const run = await startRun("Diskon 8% dong", "Dimas Aryo");
    const { conversationId } = await readRun(run);
    await inStore((tx) => saveDraft(tx, { tenantId: run.tenantId, conversationId: conversationId ?? "", name: "Dimas Aryo" }));
    return run;
  };
  const policies = async (run: Awaited<ReturnType<typeof startRun>>) =>
    (await readRun(run)).steps.flatMap((step) => (step.type === "policy" ? [step.payload] : []));

  it("batas diskon diturunkan jadi 5% di tengah run: diskon 8% yang tadinya otomatis sekarang menunggu restu", async () => {
    const run = await startWithDraft();
    const llm = script(discount(7), async () => {
      await store(lowDiscount);
      return discount(8);
    });
    await work(run, llm);
    expect(await policies(run)).toMatchObject([
      { kind: "ALLOW", mandateVersion: 1 },
      { kind: "REQUIRE_APPROVAL", ruleId: "MND-DISC", reason: "Di atas batas diskon otomatis 5%.", mandateVersion: 2 },
    ]);
    expect(await readApprovals()).toMatchObject([{ status: "pending", args: { percent: 8 } }]);
  });

  it("aksi yang dilarang ditolak, dan pelanggannya tetap dijawab", async () => {
    await store({ ...bundled, actions: { ...bundled.actions, apply_discount: "deny" } });
    const run = await startWithDraft();
    await work(run, script(discount(5), { calls: [send("Maaf Kak, belum bisa.")] }));
    expect((await policies(run))[0]).toMatchObject({ kind: "DENY", ruleId: "MND-AKSI" });
    expect((await readRun(run)).status).toBe("completed");
    expect(await readApprovals()).toEqual([]);
  });

  it("kartu yang sudah tampil tetap bisa disetujui, walau sesudah itu aksinya dilarang", async () => {
    const run = await startWithDraft();
    const llm = script(discount(20), { calls: [send("Siap, Kak.")] });
    await work(run, llm);
    await store({ ...bundled, actions: { ...bundled.actions, apply_discount: "deny" } });
    await decide({ kind: "approve" });
    await work(run, llm);
    expect(await policies(run)).toMatchObject([{ mandateVersion: 1 }, { ruleId: "MND-DISC", mandateVersion: 2 }, { ruleId: "MND-MSG" }]);
    expect((await readRun(run)).steps.filter((step) => step.type === "tool_result").map(({ payload }) => payload.ok)).toEqual([true, true]);
  });
});
