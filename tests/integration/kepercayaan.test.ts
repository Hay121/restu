import { and, eq } from "drizzle-orm";
import { describe, expect, it, onTestFinished } from "vitest";
import { decideApproval, withdrawApprovals } from "@/agent/approvals/decide";
import { saveMandate } from "@/agent/mandate/save";
import { readMandate } from "@/agent/mandate/view";
import { ownerSettingsOf, parseMandate, type OwnerSettings } from "@/agent/policy/mandate";
import type { RunRef } from "@/agent/runtime/history";
import { updateTrust } from "@/agent/trust/record";
import { readTrust } from "@/agent/trust/view";
import { auditLog, orders, tenants, trustStats } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { createSandbox } from "@/domain/demo/sandbox";
import { env } from "@/lib/env";
import { call, freshStore, readOrderByCode, saveDraft, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { inStore, storeId, startRun, readRun, readApprovals, setMandate, decide, propose } = freshStore();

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
async function settle(percent: number, decision: Decision = { kind: "approve" }, name?: string) {
  const { finish } = await ask(percent, name);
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

describe("usulan kenaikan batas", () => {
  const bundled = ownerSettingsOf(parseMandate(DEFAULT_MANDATE));
  const save = (change: Partial<OwnerSettings>, version = 1) => saveMandate(storeId(), { version, settings: { ...bundled, ...change } });
  const limits = async () => {
    const { version, settings } = await inStore((tx) => readMandate(tx));
    return { version, discount: settings.discount };
  };
  const proposals = async () => (await readApprovals()).filter(({ kind }) => kind === "mandate_change");
  const auditOf = async (entityId = "") =>
    (await inStore((tx) => tx.select().from(auditLog).where(and(eq(auditLog.entityType, "approval"), eq(auditLog.entityId, entityId))))).map(({ action, actorType }) => [action, actorType]);
  // Pelanggannya berbeda-beda, karena diskon yang sudah disetujui untuk satu pesanan tidak ditanyakan lagi.
  const [sixth, seventh, ...firstFive] = ["Lia Kusuma", "Fajar Nugroho", "Dimas Aryo", "Sari Wulandari", "Mbak Intan", "Bu Ratna", "Yoga Pratama"];
  const approve = async (...names: string[]) => {
    for (const name of names) await settle(20, { kind: "approve" }, name);
  };
  const approveFive = () => approve(...firstFive);
  const before = { version: 1, discount: { auto_max_pct: 10, hard_max_pct: 30 } };

  it("muncul sesudah lima persetujuan berturut-turut, dan sebelum disetujui tidak ada yang berubah", async () => {
    await approve(...firstFive.slice(0, 4));
    expect(await proposals()).toEqual([]);

    await approve(...firstFive.slice(4));
    const [proposal, ...others] = await proposals();
    expect(others).toEqual([]);
    expect(proposal).toMatchObject({
      status: "pending",
      runId: null,
      patternKey: "discount:15-20",
      args: { limit: "discount", from: 10, to: 20, reason: "5 permintaan diskon 15–20% terakhir kamu setujui tanpa ubahan." },
      card: {
        title: "Naikkan batas diskon otomatis dari 10% jadi 20%",
        button: "Naikkan batasnya",
        risk: "sedang",
        impact: [{ label: "Diskon otomatis", before: "10%", after: "20%" }],
        evidence: [1020, 1019, 1018, 1017, 1016].map((number) => expect.stringMatching(new RegExp(`^\\d+ \\S+ \\d\\d\\.\\d\\d disetujui: Beri diskon 20% untuk pesanan KTH-${number}$`))),
        quote: null,
        form: null,
      },
    });
    expect(await auditOf(proposal?.id)).toEqual([["approval.requested", "system"]]);
    expect(await readStats()).toMatchObject([{ streak: 5, proposalOpen: true }]);

    await approve(sixth); // Batasnya belum naik, jadi pemilik masih ditanya, dan usulannya tidak ditulis dua kali.
    expect(await limits()).toEqual(before);
    expect(await proposals()).toHaveLength(1);
  });

  it("hanya satu untuk tiap batas, walau dua polanya genap di saat yang sama", async () => {
    await inStore((tx) => tx.insert(trustStats).values(["discount:10-15", "discount:15-20"].map((patternKey) => ({ tenantId: storeId(), patternKey, streak: 4, approved: 4 }))));
    await ask(12);
    await ask(20, sixth);
    const [larger, smaller] = await readApprovals();
    if (!larger || !smaller) throw new Error("Kartunya tidak lengkap.");
    // Keputusan pertama belum tersimpan saat yang kedua datang.
    let save = () => {};
    const isSaved = new Promise<void>((resolve) => (save = resolve));
    const first = inStore((tx) => updateTrust(tx, larger, "approved").then(() => isSaved));
    const second = decideApproval({ tenantId: storeId(), approvalId: smaller.id }, { kind: "approve", messagesSeen: 0 });
    await Promise.race([second, new Promise((resolve) => setTimeout(resolve, 500))]);
    save();
    await Promise.all([first, second]);
    expect((await readStats()).map(({ streak }) => streak)).toEqual([5, 5]);
    expect(await proposals()).toHaveLength(1);
  });

  it("yang disetujui menjadi versi baru Batas Kuasa, dan permintaan berikutnya langsung dikerjakan tanpa kartu", async () => {
    await approveFive();
    expect(await decide({ kind: "approve" })).toMatchObject({ status: "approved" });

    expect(await limits()).toEqual({ version: 2, discount: { auto_max_pct: 20, hard_max_pct: 30 } });
    expect(await readStats()).toMatchObject([{ streak: 0, approved: 5, proposalOpen: false }]);
    const [change] = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "mandate.updated")));
    expect(change).toMatchObject({ actorType: "owner", summary: "Batas Kuasa versi 2. Diskon otomatis: 10% jadi 20%." });

    const cardsBefore = (await readApprovals()).length;
    const { run } = await ask(20, sixth);
    const { status, steps } = await readRun(run);
    expect(steps.flatMap((step) => (step.type === "policy" ? [step.payload] : []))[0]).toMatchObject({ kind: "ALLOW", ruleId: "MND-DISC", mandateVersion: 2 });
    expect(status).toBe("completed");
    expect(await inStore((tx) => readOrderByCode(tx, "KTH-1021"))).toMatchObject({ discountPct: 20 });
    expect(await readApprovals()).toHaveLength(cardsBefore);

    await ask(21, seventh); // Di atas batas yang baru, pemilik tetap ditanya.
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", kind: "action", policyReason: "Di atas batas diskon otomatis 20%." });
  });

  it("yang ditolak tidak mengubah apa pun, dan hitungannya mulai lagi dari nol", async () => {
    await approveFive();
    await decide({ kind: "reject" });
    expect(await limits()).toEqual(before);
    expect(await readStats()).toMatchObject([{ streak: 0, approved: 5, rejected: 0, lastRejectedAt: null, proposalOpen: false }]);

    await approve(sixth);
    expect(await readStats()).toMatchObject([{ streak: 1 }]);
    expect(await proposals()).toMatchObject([{ status: "rejected" }]);
  });

  it.each([
    ["ditekan sesudah waktunya habis", () => decide({ kind: "approve" }, later())],
    ["ditutup penyapu", () => withdrawApprovals(storeId(), later())],
  ])("yang kedaluwarsa (%s) tidak diterapkan, lalu diajukan lagi pada persetujuan berikutnya", async (_case, expire) => {
    await approveFive();
    await expire();
    const [expired] = await proposals();
    expect(expired?.status).toBe("expired");
    expect(await auditOf(expired?.id)).toEqual([["approval.requested", "system"], ["approval.expired", "system"]]);
    expect(await limits()).toEqual(before);
    expect(await readStats()).toMatchObject([{ streak: 5, proposalOpen: false }]);

    await approve(sixth);
    expect((await proposals()).map(({ status }) => status)).toEqual(["pending", "expired"]);
  });

  it("Jeda tidak menarik usulan, karena tidak ada aksi yang dihentikan", async () => {
    await approveFive();
    await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
    await withdrawApprovals(storeId());
    expect(await proposals()).toMatchObject([{ status: "pending" }]);
    await decide({ kind: "approve" });
    expect((await limits()).version).toBe(2);
  });

  it.each([
    ["dampingi", { autonomy_level: "dampingi" }],
    ["mandat dengan diskon yang selalu perlu restu", { actions: { ...bundled.actions, apply_discount: "ask" } }],
  ] as const)("tidak dibuat selama batasnya tidak dipakai (tingkat %s), lalu dibuat begitu dipakai lagi", async (_case, change) => {
    await setMandate(change);
    await approveFive();
    expect(await readStats()).toMatchObject([{ streak: 5, proposalOpen: false }]);
    expect(await proposals()).toEqual([]);

    await setMandate({});
    await approve(sixth);
    expect(await proposals()).toMatchObject([{ status: "pending", args: { from: 10, to: 20 } }]);
  });

  describe("saat disetujui", () => {
    it.each([
      ["discount:15-20", 20, "Naikkan batas diskon otomatis dari 10% jadi 20%", { discount: { auto_max_pct: 20, hard_max_pct: 30 } }],
      ["order:2000000-2500000", 2_500_000, "Naikkan batas tagihan otomatis dari Rp2.000.000 jadi Rp2.500.000", { order: { auto_max_idr: 2_500_000 } }],
      ["refund:0-50000", 50_000, "Naikkan batas refund otomatis dari Rp0 jadi Rp50.000", { refund: { auto_max_idr: 50_000 } }],
      ["shipping:5000-10000", 10_000, "Naikkan batas selisih ongkir otomatis dari Rp5.000 jadi Rp10.000", { shipping: { auto_book_when_paid: true, cost_tolerance_idr: 10_000 } }],
    ])("hanya batas yang tertulis di kartunya yang berubah: %s", async (key, to, title, change) => {
      await propose(key, to);
      expect(await proposals()).toMatchObject([{ card: { title } }]);
      await decide({ kind: "approve" });
      expect((await inStore((tx) => readMandate(tx))).settings).toEqual({ ...bundled, ...change });
    });

    it.each<[string, Partial<OwnerSettings>, string[]]>([
      ["batas otomatisnya sudah diubah pemilik", { discount: { auto_max_pct: 12, hard_max_pct: 30 } }, ["12%", "10%"]],
      ["diskon tertingginya sudah diturunkan (INV-02)", { discount: { auto_max_pct: 10, hard_max_pct: 15 } }, ["15%", "20%"]],
    ])("yang tidak cocok lagi ditolak dengan penjelasan: %s", async (_case, change, figures) => {
      await propose();
      await save(change);
      const attempt = decide({ kind: "approve" });
      await expect(attempt).rejects.toMatchObject({ code: "STALE" });
      for (const figure of figures) await expect(attempt).rejects.toThrow(figure);
      expect(await limits()).toEqual({ version: 2, discount: change.discount });
      expect(await proposals()).toMatchObject([{ status: "pending" }]);

      await decide({ kind: "reject" }); // Menolaknya selalu bisa.
      expect(await limits()).toEqual({ version: 2, discount: change.discount });
    });

    it("perubahan yang disimpan pemilik di saat yang sama tidak tertimpa", async () => {
      await propose();
      const results = await Promise.allSettled([decide({ kind: "approve" }), save({ discount: { auto_max_pct: 5, hard_max_pct: 30 } })]);
      expect(results.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
      expect((await limits()).version).toBe(2);
    });

    it("tombol yang ditekan dua kali hanya menaikkan satu versi", async () => {
      await propose();
      const clicks = await Promise.allSettled([decide({ kind: "approve" }), decide({ kind: "approve" })]);
      expect(clicks.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
      expect(clicks.find(({ status }) => status === "rejected")).toMatchObject({ reason: { code: "ALREADY_DECIDED" } });
      expect((await limits()).version).toBe(2);
    });

    it.each([
      ["angkanya", "args = jsonb_set(args, '{to}', '30')"],
      ["yang dibaca pemilik", "card = jsonb_set(card, '{title}', '\"Naikkan batas diskon otomatis dari 10% jadi 12%\"')"],
    ])("kartu yang diubah langsung di basis data tidak bisa disetujui: %s", async (_case, change) => {
      await propose();
      await owner.unsafe(`update approvals set ${change} where tenant_id = '${storeId()}'`);
      await expect(decide({ kind: "approve" })).rejects.toMatchObject({ code: "BROKEN_SEAL" });
      expect(await limits()).toEqual(before);
    });

    it("angkanya tidak bisa diganti saat disetujui", async () => {
      await propose();
      await expect(decide({ kind: "approve", value: 30 })).rejects.toMatchObject({ code: "INVALID_EDIT" });
      expect(await limits()).toEqual(before);
      expect(await proposals()).toMatchObject([{ status: "pending" }]);
    });

    it("pemilik toko lain tidak bisa memutuskannya", async () => {
      await propose();
      const [proposal] = await proposals();
      const { tenantId } = await createSandbox();
      onTestFinished(async () => void (await owner`delete from tenants where id = ${tenantId}`));
      const attempt = decideApproval({ tenantId, approvalId: proposal?.id ?? "" }, { kind: "approve", messagesSeen: 0 });
      await expect(attempt).rejects.toMatchObject({ code: "ALREADY_DECIDED" });
      expect(await proposals()).toMatchObject([{ status: "pending" }]);
      expect(await limits()).toEqual(before);
    });
  });
});

describe("yang dibaca di halaman Batas Kuasa", () => {
  const view = () => inStore((tx) => readTrust(tx));
  const count = (...rows: Partial<typeof trustStats.$inferInsert>[]) =>
    inStore((tx) => tx.insert(trustStats).values(rows.map((row) => ({ tenantId: storeId(), patternKey: "", ...row }))));

  it("belum ada yang dihitung di toko baru", async () => {
    expect(await view()).toMatchObject({ target: 5, patterns: [] });
  });

  it("tiap pola diurutkan menurut batasnya, lalu dari nilai yang paling kecil", async () => {
    await count(
      { patternKey: "refund:0-50000", streak: 1, approved: 1 },
      { patternKey: "discount:15-20", streak: 3, approved: 4, edited: 1, rejected: 2 },
      { patternKey: "discount:5-10" },
    );
    expect(await view()).toMatchObject({
      patterns: [
        { name: "diskon 5–10%", progress: { kind: "automatic" } },
        { name: "diskon 15–20%", streak: 3, approved: 4, edited: 1, rejected: 2, progress: { kind: "counting", left: 2 } },
        { name: "refund Rp0–Rp50.000", streak: 1, progress: { kind: "counting", left: 4 } },
      ],
    });
  });

  it("mengikuti usulannya, dari menunggu sampai berlaku", async () => {
    await propose();
    expect((await view())?.patterns).toMatchObject([{ progress: { kind: "proposed" } }]);
    await decide({ kind: "approve" });
    expect((await view())?.patterns).toMatchObject([{ streak: 0, approved: 5, progress: { kind: "automatic" } }]);
  });

  it("mengikuti waktu dan ambang yang dipakai saat menghitungnya", async () => {
    const config = env();
    config.TRUST_STREAK_TARGET = 3;
    onTestFinished(() => void (config.TRUST_STREAK_TARGET = 5));
    await count({ patternKey: "discount:15-20", streak: 3, approved: 3, rejected: 1, lastRejectedAt: new Date("2026-12-20T03:00:00Z") });
    const at = async (time: string) => (await inStore((tx) => readTrust(tx, new Date(time))))?.patterns[0]?.progress;
    expect(await at("2026-12-25T03:00:00Z")).toEqual({ kind: "held", until: new Date("2027-01-03T03:00:00Z") });
    expect(await at("2027-01-03T03:00:00Z")).toEqual({ kind: "due", to: 20 });
  });

  it("tidak ada bila fiturnya dimatikan", async () => {
    turnOff();
    expect(await view()).toBeNull();
  });
});

function turnOff() {
  const config = env();
  config.FEATURE_TRUST = false;
  onTestFinished(() => void (config.FEATURE_TRUST = true));
}
