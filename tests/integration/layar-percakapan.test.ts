import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { listChats, readChat } from "@/agent/console/chats";
import { LlmUnavailableError } from "@/agent/llm/chain";
import { release, replyAsOwner, takeOver } from "@/agent/runtime/control";
import { simulateStep } from "@/agent/runtime/simulate";
import { workOn } from "@/agent/runtime/triggers";
import { customers, messages } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { readCustomer } from "@/domain/customers/list";
import { createSandbox } from "@/domain/demo/sandbox";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "@/domain/demo/scenarios";
import { call, freshStore, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, say, startRun, decide } = freshStore();
const chats = () => inStore((tx) => listChats(tx));
const open = async (conversationId: string) => {
  const chat = await inStore((tx) => readChat(tx, conversationId));
  if (!chat) throw new Error("Percakapan tidak ditemukan.");
  return chat;
};
const answer = async (text: string, name?: string) => {
  const conversation = { tenantId: storeId(), ...(await say(text, name)) };
  await workOn(conversation);
  return conversation;
};

describe("daftar percakapan", () => {
  it("kosong sebelum ada yang menulis", async () => {
    expect(await chats()).toEqual([]);
  });

  it("yang menunggu pemilik di atas, lalu yang terbaru, dengan pesan terakhirnya", async () => {
    await answer(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    await answer(FIRST_SCENARIO.text);
    const { conversationId } = await say("Halo kak", "Lia Kusuma");
    await takeOver({ tenantId: storeId(), conversationId });
    await replyAsOwner({ tenantId: storeId(), conversationId, text: "Halo juga", messagesSeen: 1 });

    expect(await chats()).toMatchObject([
      { customerName: "Dimas Aryo", activity: "waiting", needsYou: true },
      { customerName: "Lia Kusuma", isTakenOver: true, needsYou: false, latest: { sender: "owner", text: "Halo juga" } },
      { customerName: "Sari Wulandari", activity: "idle", needsYou: false, latest: { sender: "agent" } },
    ]);
    await say("Masih di sana?", "Lia Kusuma");
    expect((await chats())[0]).toMatchObject({ customerName: "Lia Kusuma", needsYou: true });
  });
});

describe("isi satu percakapan", () => {
  it("langkah agen tampil di antara pesan yang memicunya dan balasannya", async () => {
    const { conversationId } = await answer(FIRST_SCENARIO.text);
    const { timeline, customer, customerId } = await open(conversationId);
    expect(timeline.map(({ kind }) => kind)).toEqual(["message", "steps", "message"]);
    expect(timeline).toMatchObject([
      { sender: "customer", text: FIRST_SCENARIO.text },
      { runId: expect.any(String), steps: expect.arrayContaining([expect.objectContaining({ label: "Cek ongkir", decision: expect.objectContaining({ kind: "ALLOW" }) })]) },
      { sender: "agent" },
    ]);
    // Balasannya sudah tampil sebagai gelembung, dan rencananya ada di Jejak.
    const steps = timeline.flatMap((entry) => (entry.kind === "steps" ? entry.steps : []));
    expect(steps.map(({ label }) => label)).not.toEqual(expect.arrayContaining(["Kirim pesan"]));
    expect(steps.map(({ label }) => label)).not.toEqual(expect.arrayContaining(["Menyusun rencana"]));
    expect(customer).toMatchObject({ name: "Sari Wulandari" });
    expect((await inStore((tx) => readCustomer(tx, customerId)))?.orders[0]).toMatchObject({ code: "KTH-1016", status: "awaiting_payment" });
  });

  it("panggilan yang isiannya salah tidak meninggalkan kelompok langkah yang kosong", async () => {
    const run = await startRun("Halo kak");
    await work(run, script({ calls: [send("")] }, { calls: [send("Halo, Kak! Mau pesan apa?")] }));
    const [chat] = await chats();
    const { timeline } = await open(chat?.id ?? "");
    expect(timeline).toMatchObject([
      { kind: "message", sender: "customer" },
      { kind: "message", sender: "agent", text: "Halo, Kak! Mau pesan apa?" },
    ]);
  });

  it("balasan yang ditahan aturan tampil sebagai langkah, karena tidak ada gelembungnya", async () => {
    const { conversationId } = await say("Halimun berapa?");
    await workOn({ tenantId: storeId(), conversationId }, { llm: script({ calls: [send("Cuma Rp10.000, Kak.")] }, { calls: [send("Sebentar ya, Kak.")] }) });
    expect((await open(conversationId)).timeline).toMatchObject([
      { sender: "customer" },
      { steps: [{ label: "Kirim pesan", decision: { kind: "DENY" } }] },
      { sender: "agent", text: "Sebentar ya, Kak." },
    ]);
  });

  // Tiap kelompok langkah menuju satu Jejak, jadi dua pekerjaan tidak boleh disatukan.
  it("langkah dua pekerjaan yang berurutan tampil sebagai dua kelompok", async () => {
    const fajar = { tenantId: storeId(), ...(await say("Halo kak", "Fajar Nugroho")) };
    const check = { calls: [call("check_payment_status", { order_code: "KTH-1014" })] };
    await workOn(fajar, { llm: script({ calls: [send("Halo, Kak!")] }, check) });
    await simulateStep(storeId(), { orderCode: "KTH-1014", step: "pay" });
    await workOn(fajar, { llm: script(check) });
    const { timeline } = await open(fajar.conversationId);
    expect(timeline.flatMap((entry) => (entry.kind === "steps" ? [entry.steps.length] : []))).toEqual([1, 1]);
  });

  it("langkah yang lebih lama daripada pesan tertuanya tidak ikut tampil", async () => {
    const { conversationId } = await answer(FIRST_SCENARIO.text);
    const newer = Array.from({ length: 50 }, (_, index) => ({ tenantId: storeId(), conversationId, sender: "customer" as const, body: `Pesan ${index}` }));
    await inStore((tx) => tx.insert(messages).values(newer));
    expect((await open(conversationId)).timeline.map(({ kind }) => kind)).toEqual(Array(50).fill("message"));
  });

  // Yang berbentuk "Jl. … No. …" sudah dikenali dari bentuknya. Alamat lain hanya dikenali dari data pelanggannya.
  it.each([
    ["selesai", "idle", { calls: [send("Masih, Kak.")] }],
    ["macet", "stuck", () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota"))],
  ])("alamat pelanggan tidak ikut terkirim ke layar lewat langkah pekerjaan yang %s", async (_case, activity, ending) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await inStore((tx) => tx.update(customers).set({ address: { street: "Griya Melati Blok C", city: "Depok", postalCode: "16424" } }).where(eq(customers.displayName, "Sari Wulandari")));
    const { conversationId } = await say("Halimun masih ada?");
    const look = { calls: [call("search_products", { query: "halimun", reason: "Untuk dikirim ke Griya Melati Blok C." })] };
    await workOn({ tenantId: storeId(), conversationId }, { llm: script(look, ending) });
    const chat = await open(conversationId);
    expect(chat.activity).toBe(activity);
    expect(JSON.stringify(chat.newsRun)).toContain("Untuk dikirim ke (alamat disamarkan).");
    expect(JSON.stringify(chat.newsRun)).not.toContain("Griya Melati");
  });

  it("langkah yang menunggu restu tetap di tempatnya sesudah diputuskan", async () => {
    const conversation = await answer(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    const lastStep = async () => (await open(conversation.conversationId)).timeline.flatMap((entry) => (entry.kind === "steps" ? entry.steps : [])).at(-1);
    expect(await lastStep()).toMatchObject({ label: "Beri diskon", approval: { status: "pending" } });
    await decide({ kind: "approve" });
    await workOn(conversation);
    const { timeline, newsRun } = await open(conversation.conversationId);
    expect(timeline.flatMap((entry) => (entry.kind === "steps" ? entry.steps : []))).toContainEqual(expect.objectContaining({ label: "Beri diskon", approval: expect.objectContaining({ status: "approved" }) }));
    expect(timeline.at(-1)).toMatchObject({ kind: "message", sender: "agent" });
    expect(newsRun).toMatchObject({ status: "completed" });
  });

  it("membawa sebab berhentinya run yang gagal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await work(await startRun("Halimun ada?"), { generate: () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota")) });
    const [chat] = await chats();
    expect(chat).toMatchObject({ activity: "stuck", needsYou: true });
    expect(await open(chat?.id ?? "")).toMatchObject({ activity: "stuck", newsRun: { status: "failed", error: expect.any(String) } });
  });

  it("kabar pembayaran yang masih antre belum dianggap pekerjaan terakhir", async () => {
    const conversation = await answer(FIRST_SCENARIO.text);
    await simulateStep(storeId(), { orderCode: "KTH-1016", step: "pay" });
    expect(await open(conversation.conversationId)).toMatchObject({ activity: "working", newsRun: { trigger: "customer_message", status: "completed" } });
    await workOn(conversation);
    expect(await open(conversation.conversationId)).toMatchObject({ activity: "idle", newsRun: { trigger: "payment_event", status: "completed" } });
  });

  it("percakapan yang dikembalikan tidak lagi dipegang pemilik", async () => {
    const conversation = await answer(FIRST_SCENARIO.text);
    await takeOver(conversation);
    expect(await open(conversation.conversationId)).toMatchObject({ isTakenOver: true });
    await release(conversation);
    expect(await open(conversation.conversationId)).toMatchObject({ isTakenOver: false });
  });

  it("percakapan toko lain dan id yang tidak ada sama-sama tidak ditemukan", async () => {
    const { conversationId } = await say("Halo");
    const other = await createSandbox();
    try {
      expect(await withTenant(other.tenantId, (tx) => readChat(tx, conversationId))).toBeNull();
      expect(await inStore((tx) => readChat(tx, crypto.randomUUID()))).toBeNull();
    } finally {
      await owner`delete from tenants where id = ${other.tenantId}`;
    }
  });
});
