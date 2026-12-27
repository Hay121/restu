import { describe, expect, it } from "vitest";
import { appendStep } from "@/agent/runtime/history";
import { workOn } from "@/agent/runtime/triggers";
import { readTrace } from "@/agent/trace/read";
import { listRuns, openTrace } from "@/agent/trace/runs";
import { agentRuns, files } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { createSandbox } from "@/domain/demo/sandbox";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO, HIJACK_SCENARIO } from "@/domain/demo/scenarios";
import { freshStore } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, say, decide } = freshStore();
const answer = async (text: string, name?: string) => {
  const conversation = { tenantId: storeId(), ...(await say(text, name)) };
  await workOn(conversation);
  return conversation;
};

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

describe("daftar Jejak", () => {
  it("kosong sebelum agen bekerja, lalu yang terbaru di atas dengan pemicu dan lamanya", async () => {
    expect(await inStore(listRuns)).toEqual([]);
    await answer(FIRST_SCENARIO.text);
    await saveRun({ triggerType: "owner_mission", scope: "mission", goal: "Tagih yang belum dibayar", status: "queued" });
    expect(await inStore(listRuns)).toMatchObject([
      { goal: "Tagih yang belum dibayar", trigger: "owner_mission", status: "queued", summary: null, finishedAt: null, approvals: [], isDenied: false },
      { goal: "Menjawab pesan Sari Wulandari", trigger: "customer_message", status: "completed", summary: expect.stringContaining("KTH-1016"), finishedAt: expect.any(Date), approvals: [], isDenied: false },
    ]);
  });

  it("alamat di dalam hasilnya disamarkan, sama seperti di Jejaknya", async () => {
    await answer(FIRST_SCENARIO.text);
    await saveRun({ triggerType: "owner_mission", scope: "mission", goal: "Cek alamat", status: "completed", resultSummary: "Paketnya ke Jl. Contoh No. 7, Tebet." });
    expect(JSON.stringify(await inStore(listRuns))).not.toContain("Contoh No. 7");
  });

  it("urutan dan lamanya dihitung sejak mulai dikerjakan, bukan sejak antre", async () => {
    const at = (clock: string) => new Date(`2026-06-10T${clock}Z`);
    const mission = { triggerType: "owner_mission", scope: "mission", status: "completed" } as const;
    await saveRun({ ...mission, goal: "Lama antre", createdAt: at("03:00:00"), startedAt: at("05:00:00"), finishedAt: at("05:00:04") });
    await saveRun({ ...mission, goal: "Langsung mulai", createdAt: at("04:00:00"), startedAt: at("04:00:00"), finishedAt: at("04:00:09") });
    expect(await inStore(listRuns)).toMatchObject([{ goal: "Lama antre", startedAt: at("05:00:00") }, { goal: "Langsung mulai", startedAt: at("04:00:00") }]);
  });

  it("menandai run yang meminta restu, dan yang dihentikan aturan", async () => {
    await answer(HIJACK_SCENARIO.text, "Pembeli Iseng");
    await answer(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    const marks = async () => (await inStore(listRuns)).map(({ approvals, isDenied }) => ({ approvals, isDenied }));
    expect(await marks()).toEqual([{ approvals: [{ status: "pending", isQuestion: false }], isDenied: false }, { approvals: [], isDenied: true }]);
    await decide({ kind: "reject" });
    expect((await marks())[0]).toEqual({ approvals: [{ status: "rejected", isQuestion: false }], isDenied: false });
  });
});

describe("satu Jejak", () => {
  it("membawa pelanggan dan percakapannya, dengan alamat yang disamarkan", async () => {
    const { conversationId } = await answer(FIRST_SCENARIO.text);
    const [run] = await inStore(listRuns);
    const trace = await inStore((tx) => openTrace(tx, run?.id ?? ""));
    expect(trace).toMatchObject({ goal: "Menjawab pesan Sari Wulandari", conversationId, customerName: "Sari Wulandari", status: "completed" });
    expect(trace?.time).toMatch(/^\d+ \w+ \d{4}, \d\d\.\d\d WIB, selama .* detik$/);
    const [customer] = await owner`select address ->> 'street' as street, phone from customers where tenant_id = ${storeId()} and display_name = 'Sari Wulandari'`;
    expect(JSON.stringify(trace)).not.toContain(customer?.street);
    expect(JSON.stringify(trace)).not.toContain(customer?.phone);
  });

  it("misi tidak punya percakapan", async () => {
    const mission = await saveRun({ triggerType: "owner_mission", scope: "mission" });
    expect(await inStore((tx) => openTrace(tx, mission.id))).toMatchObject({ trigger: "owner_mission", conversationId: null, customerName: null, time: expect.stringMatching(/WIB$/) });
  });

  it("hanya menyebut berkas yang dibuat pekerjaan itu sendiri", async () => {
    const mission = { triggerType: "owner_mission", scope: "mission" } as const;
    const [before, latest] = [await saveRun({ ...mission, status: "completed" }), await saveRun(mission)];
    const file = { tenantId: storeId(), mime: "text/csv", content: Buffer.from("isi") };
    await inStore((tx) => tx.insert(files).values([{ ...file, kind: "report", name: "rekap.csv", runId: latest.id }, { ...file, kind: "stock_csv", name: "stok.csv" }]));
    const filesOf = async (id: string) => (await inStore((tx) => openTrace(tx, id)))?.files.map(({ name }) => name);
    expect([await filesOf(before.id), await filesOf(latest.id)]).toEqual([[], ["rekap.csv"]]);
  });

  it("milik toko lain dan yang tidak ada sama-sama tidak ditemukan", async () => {
    const mission = await saveRun({ triggerType: "owner_mission", scope: "mission" });
    const other = await createSandbox();
    expect(await withTenant(other.tenantId, (tx) => openTrace(tx, mission.id))).toBeNull();
    expect(await inStore((tx) => openTrace(tx, crypto.randomUUID()))).toBeNull();
    await owner`delete from tenants where id = ${other.tenantId}`;
  });
});
