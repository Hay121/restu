import { describe, expect, it } from "vitest";
import { listMissions } from "@/agent/console/missions";
import { appendStep } from "@/agent/runtime/history";
import { workOn } from "@/agent/runtime/triggers";
import { agentRuns, files } from "@/db/schema";
import { FIRST_SCENARIO, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { listMissionTemplates } from "@/domain/demo/templates";
import { saveStockFile } from "@/domain/files/stock-file";
import { call, freshStore } from "./agent-helpers";

const { storeId, inStore, say } = freshStore();
const missions = () => inStore(listMissions);
const at = (clock: string) => new Date(`2026-06-10T${clock}Z`);

// Baris run misi yang ditulis langsung, supaya layarnya bisa diuji tanpa menjalankan agennya.
const saveMission = (run: Partial<typeof agentRuns.$inferInsert> = {}) =>
  inStore(async (tx) => {
    const mission = { tenantId: storeId(), triggerType: "owner_mission", scope: "mission", goal: MISSION_TEMPLATES[0].text, mandateVersion: 1, autonomyLevel: "mandat" } as const;
    const [saved] = await tx.insert(agentRuns).values({ ...mission, ...run }).returning();
    if (!saved) throw new Error("Misi tidak tersimpan.");
    return { tenantId: storeId(), runId: saved.id };
  });

it("contoh perintah yang membaca berkas stok menyuruh mengunggah dulu selama belum ada berkasnya", async () => {
  const waiting = async () => (await inStore(listMissionTemplates)).filter(({ needsUpload }) => needsUpload).map(({ title }) => title);
  expect(await waiting()).toEqual(["Perbarui stok dari berkas CSV"]);
  await inStore((tx) => saveStockFile(tx, { tenantId: storeId(), name: "stok.csv", content: Buffer.from("sku,stok\n") }));
  expect(await waiting()).toEqual([]);
});

describe("daftar misi", () => {
  it("kosong sebelum pemilik memberi perintah, walau Restu sudah membalas pelanggan", async () => {
    await workOn({ tenantId: storeId(), ...(await say(FIRST_SCENARIO.text)) });
    expect(await missions()).toEqual([]);
  });

  it("yang terbaru di atas, dengan rencana, laporan, dan sebab berhentinya", async () => {
    const plan = [{ title: "Cari pesanan yang belum dibayar", status: "done" as const }];
    await saveMission({ goal: "Yang pertama", status: "failed", error: "jatah AI habis", createdAt: at("01:00:00"), finishedAt: at("01:00:09") });
    await saveMission({ goal: "Yang kedua", status: "completed", plan, resultSummary: "Tidak ada yang perlu ditagih.", createdAt: at("02:00:00"), finishedAt: at("02:00:04") });
    await saveMission({ goal: "Yang ketiga", createdAt: at("03:00:00") });
    expect(await missions()).toMatchObject([
      { goal: "Yang ketiga", status: "queued", plan: [], report: null, finishedAt: null },
      { goal: "Yang kedua", status: "completed", plan, report: "Tidak ada yang perlu ditagih.", error: null, finishedAt: at("02:00:04") },
      { goal: "Yang pertama", status: "failed", report: null, error: "jatah AI habis" },
    ]);
  });

  it("berkas yang dibuat ikut misinya sendiri, dan yang diunggah pemilik tidak ikut mana pun", async () => {
    const { runId } = await saveMission({ status: "completed", createdAt: at("01:00:00") });
    await saveMission({ status: "completed", createdAt: at("02:00:00") });
    const file = { tenantId: storeId(), mime: "text/csv", content: Buffer.from("isi") };
    await inStore((tx) => tx.insert(files).values([{ ...file, kind: "report", name: "rekap.csv", runId }, { ...file, kind: "stock_csv", name: "stok.csv" }]));
    expect((await missions()).map(({ files: made }) => made)).toEqual([[], [{ id: expect.any(String), runId, kind: "report", name: "rekap.csv" }]]);
  });

  it("yang sedang berjalan menyebut langkah terakhirnya", async () => {
    const mission = await saveMission({ status: "running" });
    expect(await missions()).toMatchObject([{ lastStep: null }]);
    const payload = { text: "", toolCalls: [{ id: "p1", ...call("check_payment_status", { order_code: "KTH-1011" }) }], usage: { inputTokens: 0, outputTokens: 0 }, model: "uji" };
    await inStore((tx) => appendStep(tx, mission, { type: "model", payload, providerRaw: null, durationMs: 0 }));
    expect(await missions()).toMatchObject([{ lastStep: { sentence: expect.stringContaining("KTH-1011"), isRunning: true } }]);
  });
});
