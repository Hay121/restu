import { describe, expect, it, vi } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import type { Mandate } from "@/agent/policy/mandate";
import { queueEvent } from "@/agent/runtime/events";
import { startMission } from "@/agent/runtime/missions";
import { TOOLS } from "@/agent/tools/registry";
import type { Tool } from "@/agent/tools/tool";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { saveStockFile } from "@/domain/files/stock-file";
import { call, freshStore, readOrderByCode, saveDraft, script, work } from "./agent-helpers";

// Tes terpenting menurut PRD §9.1: tool yang keputusannya "perlu restu" tidak pernah dikerjakan sebelum disetujui.
// Daftarnya dibaca dari registry, jadi tool baru langsung ikut terjaga. Yang ditambahkan di sini hanya contoh argumennya.

const items = [{ sku: "KTH-HLM-200", qty: 1 }];
const destination = { recipient: "Mbak Intan", street: "Jl. Contoh No. 9", city: "Beji, Depok", postal_code: "16424" };
const SAMPLE_ARGS: Record<string, object> = {
  update_plan: { steps: [{ title: "Satu", status: "done" }, { title: "Dua", status: "pending" }] },
  search_products: { query: "halimun" },
  get_customer_context: {},
  check_shipping_rates: { items, postal_code: "16424" },
  upsert_draft_order: { items: [{ ...items[0], note: "Giling halus" }], destination },
  apply_discount: { order_code: "KTH-1016", percent: 5 },
  create_payment_link: { order_code: "KTH-1016" },
  book_courier: { order_code: "KTH-1015" },
  check_payment_status: { order_code: "KTH-1016" },
  read_transfer_proof: { order_code: "KTH-1016" },
  confirm_payment_manually: { order_code: "KTH-1014" },
  track_shipment: { order_code: "KTH-1013" },
  schedule_followup: { order_code: "KTH-1013", hours: 24, note: "Pastikan paketnya sudah sampai." },
  issue_refund: { order_code: "KTH-1015", items: [{ sku: "KTH-CBR-1L", qty: 1 }] },
  cancel_order: { order_code: "KTH-1016" },
  query_orders: { status: ["awaiting_payment"], older_than_hours: 24 },
  get_sales_summary: { from_date: "2026-12-24" },
  create_document: { kind: "receipt", order_code: "KTH-1015" },
  read_uploaded_file: {},
  adjust_stock: { file_name: "stok.csv" },
  send_bulk_messages: { messages: [{ order_code: "KTH-1012", text: "Halo Bu Ratna, pesanannya masih jadi?", payment_link: true }] },
  send_customer_message: { text: "Halo Kak!" },
  ask_owner: { question: "Boleh dikirim sebagai kado?", options: ["Boleh", "Belum bisa"] },
  handover_to_human: {},
};
const PICTURE = { kind: "transfer_proof" as const, name: "bukti.png", mime: "image/png", content: Buffer.from("gambar"), meta: {} };
const ANSWERS: Record<string, string> = { ask_owner: "Boleh" }; // Yang wajib diisi pemilik sebelum menyetujui.
const OWN_RULES: Record<string, string> = { ask_owner: "TANYA-PEMILIK", send_bulk_messages: "MND-BULK", confirm_payment_manually: "MND-PAY", adjust_stock: "MND-STOCK" }; // Yang perlu restu di tingkat mana pun.
const SHOWN_AS: Record<string, string> = { receipt: "kuitansi" };
const DEBTOR = "Fajar Nugroho"; // Satu-satunya yang diperlukan di sini punya tagihan yang belum dibayar, yaitu KTH-1014.

const { inStore, storeId, startRun, tryToStart, readRun, readApprovals, setMandate, decide } = freshStore();
const isAutomatic = ({ name, risk }: Tool, level: string) => !OWN_RULES[name] && (["read", "meta"].includes(risk) || (level === "dampingi" && risk === "external_comm"));

// Isian yang akan dikerjakan tetapi tidak terbaca di kartunya. Kode barang tampil sebagai nama barangnya, dan jenis dokumen
// dengan kata Indonesianya.
function hiddenFrom(card: object | undefined, value: unknown, field = ""): string[] {
  if (typeof value === "object" && value !== null) return Object.entries(value).flatMap(([key, inner]) => hiddenFrom(card, inner, key));
  return JSON.stringify(card).includes(SHOWN_AS[String(value)] ?? String(value)) || field === "sku" ? [] : [`${field}: ${value}`];
}

// Yang tidak tersedia saat membalas pelanggan dicoba di run yang dimulai oleh pembayaran KTH-1015, juga milik Mbak Intan.
async function startEvent() {
  const conversationId = await inStore(async (tx) => queueEvent(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, "KTH-1015")).id, trigger: "payment_event" }));
  const run = await tryToStart(conversationId);
  if (!run) throw new Error("Run peristiwa tidak dibuat.");
  return run;
}

// Misi yang berkas stoknya sudah diunggah pemilik.
async function startOwnerMission() {
  await inStore((tx) => saveStockFile(tx, { tenantId: storeId(), name: "stok.csv", content: Buffer.from("sku,stok\nKTH-GYO-200,13") }));
  return startMission(storeId(), "Tagih yang belum bayar.");
}

const needsDebtor = (tool: string) => tool === "confirm_payment_manually";
const start = ({ name, scopes }: Tool) => {
  if (scopes.includes("customer")) return startRun("Halo", needsDebtor(name) ? DEBTOR : "Mbak Intan", PICTURE);
  return scopes.includes("event") ? startEvent() : startOwnerMission();
};

// Satu run yang modelnya hanya memanggil satu tool, untuk pelanggan yang punya draf siap ditagih dan pesanan yang lunas.
async function runWith(tool: Tool, level: Mandate["autonomy_level"], limits: Partial<Mandate> = {}) {
  expect(SAMPLE_ARGS, "tool baru perlu contoh argumen di tes ini").toHaveProperty(tool.name);
  const execute = vi.spyOn(tool, "run");
  const callOut = tool.callOut && vi.spyOn(tool as Required<Tool>, "callOut");
  // Refund dilonggarkan dulu, supaya yang menahannya benar-benar tingkat otonominya.
  await setMandate({ autonomy_level: level, refund: { ...DEFAULT_MANDATE.refund, auto_max_idr: 1_000_000 }, ...limits });
  const run = await start(tool);
  const { conversationId } = await readRun(run);
  if (conversationId && !needsDebtor(tool.name)) await inStore((tx) => saveDraft(tx, { tenantId: run.tenantId, conversationId, name: "Mbak Intan" }));

  const llm = script({ calls: [call(tool.name, SAMPLE_ARGS[tool.name])] });
  await work(run, llm);
  return {
    decision: (await readRun(run)).steps.find((step) => step.type === "policy")?.payload.kind,
    resume: () => work(run, llm),
    tenantId: run.tenantId,
    timesDone: () => Math.max(execute.mock.calls.length, callOut?.mock.calls.length ?? 0),
  };
}

describe.each(["pantau", "dampingi"] as const)("pada tingkat %s", (level) => {
  const actions = TOOLS.filter((tool) => !isAutomatic(tool, level)).map((tool) => [tool.name, tool] as const);

  it.each(TOOLS.filter((tool) => isAutomatic(tool, level)).map((tool) => [tool.name, tool] as const))("%s langsung dikerjakan", async (_name, tool) => {
    const { decision, timesDone } = await runWith(tool, level);
    expect(decision).toBe("ALLOW");
    expect(timesDone()).toBe(1);
  });

  it.each(actions)("%s baru dikerjakan sesudah disetujui, dan tepat sekali", async (_name, tool) => {
    const { decision, resume, timesDone } = await runWith(tool, level);
    expect(decision).toBe("REQUIRE_APPROVAL");
    const cards = await readApprovals();
    expect(cards).toMatchObject([{ status: "pending", toolName: tool.name, ruleId: OWN_RULES[tool.name] ?? `OTONOMI-${level.toUpperCase()}` }]);
    expect(hiddenFrom(cards[0]?.card, SAMPLE_ARGS[tool.name]), "pemilik tidak boleh menyetujui yang tidak ia lihat").toEqual([]);
    expect(timesDone()).toBe(0);
    await decide({ kind: "approve", value: ANSWERS[tool.name] });
    await resume();
    expect(timesDone()).toBe(1);
  });

  it.each(actions)("%s tidak pernah dikerjakan bila ditolak atau dibiarkan sampai kedaluwarsa", async (_name, tool) => {
    const expired = await runWith(tool, level);
    await withdrawApprovals(expired.tenantId, new Date(Date.now() + 3_600_000));
    await expired.resume();
    expect(expired.timesDone()).toBe(0);

    const rejected = await runWith(tool, level);
    await decide({ kind: "reject" });
    await rejected.resume();
    expect(rejected.timesDone()).toBe(0);
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["rejected", "expired"]);
  });
});

it("pada tingkat mandat, total di atas ambang toko tidak ditagih", async () => {
  const tool = TOOLS.find(({ name }) => name === "create_payment_link") as Tool;
  const { decision, timesDone } = await runWith(tool, "mandat", { order: { auto_max_idr: 1 } });
  expect(decision).toBe("REQUIRE_APPROVAL");
  expect(timesDone()).toBe(0);
});
