import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pauseAgent } from "@/agent/runtime/control";
import { startMission } from "@/agent/runtime/missions";
import { tick } from "@/agent/runtime/tick";
import { agentRuns, messages, orders, payments, products, tenants, webhookEvents } from "@/db/schema";
import { purgeExpiredSandboxes } from "@/domain/demo/sandbox";
import { mockPayments } from "@/integrations/payments/mock";
import { listUnfinishedStores } from "@/domain/store/unfinished";
import { listStoresBehind } from "@/domain/telegram/link";
import * as logger from "@/lib/logger";
import { deleteOldCounters, takeSlot } from "@/lib/ratelimit";
import { call, freshStore, saveDraft, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";
import { askOwner, fakeTelegram, linkAccount, setTelegram } from "./telegram-tiruan";

// Basis data ujinya dipakai banyak berkas tes sekaligus. Penyapu yang sebenarnya akan ikut mengerjakan toko milik tes
// lain, jadi di sini ia hanya diberi toko tes ini. Fungsi yang aslinya diperiksa sendiri di bawah.
vi.mock("@/domain/store/unfinished", async (original) => {
  const real = await original<typeof import("@/domain/store/unfinished")>();
  return { listUnfinishedStores: vi.fn(real.listUnfinishedStores) };
});
vi.mock("@/domain/telegram/link", async (original) => ({ ...(await original<typeof import("@/domain/telegram/link")>()), listStoresBehind: vi.fn() }));
vi.mock("@/domain/demo/sandbox", async (original) => ({ ...(await original<typeof import("@/domain/demo/sandbox")>()), purgeExpiredSandboxes: vi.fn() }));
vi.mock("@/lib/ratelimit", async (original) => {
  const real = await original<typeof import("@/lib/ratelimit")>();
  return { ...real, deleteOldCounters: vi.fn(real.deleteOldCounters) };
});

const { inStore, storeId, say, startRun, readRun, readChat, readApprovals, setMandate, pay } = freshStore();
const noon = new Date("2020-01-10T05:00:00Z"); // Jauh dari hitungan yang dipakai tes lain.
const sweep = (...storeIds: string[]) => {
  vi.mocked(listUnfinishedStores).mockResolvedValueOnce(storeIds.length > 0 ? storeIds : [storeId()]);
  return tick();
};
const senders = async () => (await readChat()).map(({ sender }) => sender);
const backdate = (conversationId: string) => owner`update messages set created_at = now() - interval '1 minute' where conversation_id = ${conversationId}`;
const eventRuns = async () =>
  (await inStore((tx) => tx.select().from(agentRuns).where(eq(agentRuns.scope, "event")))).map(({ triggerType, status }) => ({ trigger: triggerType, status }));
const isListed = async () => (await listUnfinishedStores(10_000)).includes(storeId());

beforeEach(() => {
  vi.mocked(purgeExpiredSandboxes).mockResolvedValue();
  vi.mocked(deleteOldCounters).mockResolvedValue();
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("kartu di Telegram", () => {
  let telegram: ReturnType<typeof fakeTelegram>;
  beforeEach(async () => {
    telegram = fakeTelegram();
    vi.mocked(listStoresBehind).mockImplementation(async () => [storeId()]); // Toko milik tes lain tidak ikut disapu.
    await linkAccount(storeId());
    return () => vi.unstubAllGlobals();
  });

  it("yang tadi gagal terkirim dikirim menyusul", async () => {
    await askOwner({ startRun });
    await sweep();
    expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Boleh dibungkus kado?") }]);
  });

  it("yang waktunya habis berubah di sapuan yang sama", async () => {
    await askOwner({ startRun });
    await sweep();
    await owner`update approvals set expires_at = now() - interval '1 second' where tenant_id = ${storeId()}`;
    await sweep();
    expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Waktunya habis sebelum diputuskan"), buttons: [] }]);
  });

  it("tidak dicari selama fiturnya mati", async () => {
    setTelegram({ FEATURE_TELEGRAM: false });
    await sweep();
    expect(listStoresBehind).not.toHaveBeenCalled();
  });
});

describe("tanpa ada yang membuka aplikasinya", () => {
  it("kartu yang waktunya habis dibatalkan, dan pelanggannya dikabari", async () => {
    const run = await startRun("Boleh bayar di tempat?");
    await work(run, script({ calls: [call("ask_owner", { question: "Boleh bayar di tempat?" })] }));
    await owner`update approvals set expires_at = now() - interval '1 second' where run_id = ${run.runId}`;
    await sweep();
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["expired"]);
    expect((await readRun(run)).status).toBe("cancelled");
    expect((await readChat()).at(-1)).toMatchObject({ sender: "system", body: expect.stringContaining("belum sempat menjawab") });
  });

  it("tindak lanjut yang waktunya tiba dikerjakan", async () => {
    const run = await startRun("Aku bayar nanti ya", "Fajar Nugroho");
    const later = call("schedule_followup", { order_code: "KTH-1014", hours: 1, note: "Periksa pembayarannya." });
    await work(run, script({ calls: [later] }, { calls: [send("Siap, Kak.")] }));
    await sweep();
    expect(await eventRuns()).toEqual([]); // Belum waktunya.
    await owner`update scheduled_jobs set run_at = now() - interval '1 second' where tenant_id = ${storeId()}`;
    await sweep();
    expect(await eventRuns()).toEqual([{ trigger: "schedule", status: "completed" }]);
  });

  it("pesan yang terlewat dan run yang ditinggal prosesnya dikerjakan", async () => {
    const { conversationId } = await say("Halo");
    await sweep(); // Pesannya baru masuk. Pekerjanya sendiri masih menunggu pelanggan selesai mengetik.
    expect(await senders()).toEqual(["customer"]);
    await backdate(conversationId);
    await sweep();
    expect(await senders()).toEqual(["customer", "agent"]);

    const abandoned = await startRun("Halo?", "Dimas Aryo");
    await sweep();
    expect((await readRun(abandoned)).status).toBe("completed");
  });

  it("misi yang ditinggal prosesnya dilanjutkan, tetapi yang masih dipegang pekerja tidak diganggu", async () => {
    const run = await startMission(storeId(), "Tagih yang belum bayar.");
    expect(await isListed()).toBe(true);
    await owner`update agent_runs set locked_until = now() + interval '1 minute', lock_token = gen_random_uuid() where id = ${run.runId}`;
    await sweep();
    expect((await readRun(run)).status).toBe("running");
    await owner`update agent_runs set locked_until = now() - interval '1 second' where id = ${run.runId}`;
    await sweep();
    expect((await readRun(run)).status).toBe("completed");
  });

  it("stok draf yang ditinggal dilepas", async () => {
    const { conversationId } = await say("Halimun 1");
    await inStore((tx) => tx.update(messages).set({ answeredAt: new Date() }));
    await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId, name: "Sari Wulandari" }));
    const reserved = async () => (await inStore((tx) => tx.select().from(products).where(eq(products.sku, "KTH-HLM-200"))))[0]?.reserved;
    const before = (await reserved()) ?? 0;
    await sweep();
    expect(await reserved()).toBe(before);

    await inStore((tx) => tx.update(orders).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(orders.status, "draft")));
    await sweep();
    expect(await reserved()).toBe(before - 1);
    expect(await inStore((tx) => tx.select().from(orders).where(and(eq(orders.code, "KTH-1016"), eq(orders.status, "cancelled"))))).toHaveLength(1);
  });
});

// KTH-1012 milik Bu Ratna belum dibayar. KTH-1011 milik Lia sudah, tetapi kabarnya belum sampai ke toko.
describe("tagihan yang lewat waktu", () => {
  const readBill = (code: string) =>
    inStore(async (tx) => {
      const [bill] = await tx.select({ order: orders, payment: payments }).from(orders).innerJoin(payments, eq(payments.orderId, orders.id)).where(eq(orders.code, code));
      if (!bill) throw new Error(`${code} tidak punya tagihan.`);
      return bill;
    });
  const expire = (code: string) => inStore((tx) => tx.update(orders).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(orders.code, code)));

  it("ditutup di penyedianya, lalu pesanannya dibatalkan", async () => {
    const close = vi.spyOn(mockPayments, "close");
    await expire("KTH-1012");
    expect(await isListed()).toBe(true);
    await sweep();
    expect(close).toHaveBeenCalledTimes(1);
    expect(await readBill("KTH-1012")).toMatchObject({ order: { status: "cancelled" }, payment: { status: "expired", linkClosedAt: expect.any(Date) } });
    expect(await isListed()).toBe(false);
    await sweep();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("yang ternyata sudah dibayar dilunasi dan langsung diurus agen", async () => {
    await expire("KTH-1011");
    await sweep();
    expect(await readBill("KTH-1011")).toMatchObject({ order: { status: "processing" }, payment: { status: "paid", linkClosedAt: null } });
    expect(await eventRuns()).toEqual([{ trigger: "payment_event", status: "completed" }]);
  });

  it("menunggu menit berikutnya bila penyedianya sedang tidak bisa dihubungi", async () => {
    const logError = vi.spyOn(logger, "logError").mockImplementation(() => {});
    const close = vi.spyOn(mockPayments, "close").mockRejectedValueOnce(new Error("mati"));
    await expire("KTH-1012");
    await sweep();
    expect(logError.mock.calls.map(([event]) => event)).toEqual(["tautan bayar gagal ditutup"]);
    expect(await readBill("KTH-1012")).toMatchObject({ order: { status: "awaiting_payment" }, payment: { status: "pending" } });
    await sweep();
    expect(close).toHaveBeenCalledTimes(2);
    expect(await readBill("KTH-1012")).toMatchObject({ order: { status: "cancelled" } });
  });

  it("tautan pesanan yang sudah diganti juga ditutup, dan yang telanjur dibayar tetap diurus", async () => {
    const old = await readBill("KTH-1012");
    await inStore((tx) => tx.update(orders).set({ status: "cancelled" }).where(eq(orders.id, old.order.id)));
    await inStore((tx) => tx.update(payments).set({ status: "expired" }).where(eq(payments.id, old.payment.id)));
    expect(await isListed()).toBe(true);
    await inStore((tx) => tx.update(payments).set({ raw: { mock_status: "paid" } }).where(eq(payments.id, old.payment.id)));
    await sweep();
    expect(await readBill("KTH-1012")).toMatchObject({ order: { status: "cancelled" }, payment: { status: "paid" } });
    expect(await eventRuns()).toEqual([{ trigger: "payment_event", status: "waiting_approval" }]); // Dananya menunggu restu untuk dikembalikan.
  });
});

describe("kabar penyedia yang tertinggal", () => {
  it("diproses, dan agennya langsung bekerja", async () => {
    const [bill] = await inStore((tx) => tx.select().from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1011")));
    await inStore((tx) =>
      tx.insert(webhookEvents).values({ tenantId: storeId(), provider: "mock", eventId: `sapu:${bill?.payments.providerRef}`, kind: "payment", providerRef: bill?.payments.providerRef ?? "" }),
    );
    expect(await isListed()).toBe(true);
    await sweep();
    expect(await eventRuns()).toEqual([{ trigger: "payment_event", status: "completed" }]);
  });

  it("peristiwa yang antre menunggu pekerjanya sendiri dulu, dan menunggu pemilik selama dijeda", async () => {
    const [bill] = await inStore((tx) => tx.select().from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1012")));
    await pay(bill?.payments.providerRef ?? "");
    expect(await isListed()).toBe(true);
    await sweep();
    expect(await eventRuns()).toEqual([{ trigger: "payment_event", status: "queued" }]);

    await owner`update agent_runs set created_at = now() - interval '1 minute' where tenant_id = ${storeId()}`;
    await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
    expect(await isListed()).toBe(false);
    await sweep();
    expect(await eventRuns()).toEqual([{ trigger: "payment_event", status: "queued" }]);
    await inStore((tx) => tx.update(tenants).set({ agentPaused: false }));
    await sweep();
    expect(await eventRuns()).toEqual([{ trigger: "payment_event", status: "completed" }]);
  });
});

// Kartunya bisa berlaku sampai satu jam, dan yang ditimbang pemilik draf ini.
it("draf yang kartunya masih menunggu pemilik tidak dianggap ditinggal", async () => {
  const run = await startRun("Halimun 1, diskon 20% dong", "Dimas Aryo");
  const draft = call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] });
  await work(run, script({ calls: [draft] }, { calls: [call("apply_discount", { order_code: "KTH-1016", percent: 20 })] }));
  await inStore((tx) => tx.update(orders).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(orders.status, "draft")));
  const status = async () => (await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1016"))))[0]?.status;
  await sweep();
  expect(await status()).toBe("draft");
  await pauseAgent(storeId()); // Kartunya ditarik, jadi tidak ada lagi yang memerlukan drafnya.
  await sweep();
  expect(await status()).toBe("cancelled");
});

it("yang dijeda pemilik tidak dikerjakan", async () => {
  await backdate((await say("Halo")).conversationId);
  await pauseAgent(storeId());
  await sweep();
  expect(await senders()).toEqual(["customer"]);
});

it("dua penyapu yang berjalan bersamaan tidak menjawab dua kali", async () => {
  await backdate((await say("Halo")).conversationId);
  await Promise.all([sweep(), sweep()]);
  expect(await senders()).toEqual(["customer", "agent"]);
  expect(await inStore((tx) => tx.select().from(agentRuns))).toHaveLength(1);
});

it("paling banyak tiga percakapan sekali jalan, sisanya di menit berikutnya", async () => {
  for (const name of ["Sari Wulandari", "Dimas Aryo", "Mbak Intan", "Bu Ratna"]) await backdate((await say("Halo", name)).conversationId);
  await sweep();
  expect(await inStore((tx) => tx.select().from(agentRuns))).toHaveLength(3);
  await sweep();
  expect((await inStore((tx) => tx.select().from(agentRuns))).map(({ status }) => status)).toEqual(Array(4).fill("completed"));
});

it("bagian yang gagal tidak menghalangi yang lain, dan tercatat", async () => {
  const logError = vi.spyOn(logger, "logError").mockImplementation(() => {});
  vi.mocked(purgeExpiredSandboxes).mockRejectedValueOnce(new Error("gangguan buatan tes"));
  vi.mocked(deleteOldCounters).mockRejectedValueOnce(new Error("gangguan buatan tes"));
  await backdate((await say("Halo")).conversationId);
  await sweep("bukan-id-toko", storeId());
  expect(await senders()).toEqual(["customer", "agent"]);
  expect(logError.mock.calls.map(([event]) => event)).toEqual(["toko lama gagal dihapus", "hitungan lama gagal dihapus", "toko gagal disapu"]);
});

it("toko demo yang sudah lewat masanya ikut dihapus", async () => {
  await sweep();
  expect(purgeExpiredSandboxes).toHaveBeenCalledOnce();
  expect(deleteOldCounters).toHaveBeenCalledOnce();
});

it("hitungan batas laju dihapus sesudah dua hari", async () => {
  const real = await vi.importActual<typeof import("@/lib/ratelimit")>("@/lib/ratelimit");
  const scope = `uji-penyapu:${storeId()}`;
  const count = async (now: Date) => takeSlot({ scope, limit: 1, windowSeconds: 86_400, now });
  const old = new Date("2020-01-07T05:00:00Z"), recent = new Date("2020-01-09T05:00:00Z");
  for (const day of [old, recent, noon]) expect(await count(day)).toBe(true);
  await real.deleteOldCounters(noon);
  const left = await owner`select window_start from usage_counters where scope = ${scope} order by window_start`;
  expect(left.map((row) => row.window_start.toISOString().slice(0, 10))).toEqual(["2020-01-09", "2020-01-10"]);
  await owner`delete from usage_counters where scope = ${scope}`;
});

describe("toko yang perlu disapu", () => {
  it("toko yang tenang tidak ikut", async () => {
    expect(await isListed()).toBe(false);
  });

  it("yang pesannya belum diambil, kecuali sedang dijeda", async () => {
    await say("Halo");
    expect(await isListed()).toBe(true);
    await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
    expect(await isListed()).toBe(false);
  });

  it("yang run-nya masih terbuka, juga selagi menunggu restu di toko yang dijeda", async () => {
    await setMandate({ autonomy_level: "pantau" });
    const run = await startRun("Halimun masih ada?");
    expect(await isListed()).toBe(true);
    await work(run, script({ calls: [call("ask_owner", { question: "Masih ada?" })] }));
    await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
    expect(await isListed()).toBe(true);
    await inStore((tx) => tx.update(tenants).set({ agentPaused: false }));
    await inStore((tx) => tx.update(agentRuns).set({ status: "cancelled" }));
    expect(await isListed()).toBe(false);
  });

  it("yang drafnya sudah kedaluwarsa", async () => {
    const { conversationId } = await say("Halimun 1");
    await inStore((tx) => tx.update(messages).set({ answeredAt: new Date() }));
    await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId, name: "Sari Wulandari" }));
    expect(await isListed()).toBe(false);
    await inStore((tx) => tx.update(orders).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(orders.status, "draft")));
    expect(await isListed()).toBe(true);
  });

  it("tidak lebih banyak dari yang diminta", async () => {
    await say("Halo");
    expect(await listUnfinishedStores(0)).toEqual([]);
    expect(await listUnfinishedStores(1)).toHaveLength(1);
  });
});
