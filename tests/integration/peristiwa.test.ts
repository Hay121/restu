import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import { pauseAgent, release, resumeAgent, retry, takeOver } from "@/agent/runtime/control";
import { listConversations } from "@/agent/runtime/conversations";
import { settlePayment } from "@/agent/runtime/events";
import { findStoreOf, processInbox, receiveEvent } from "@/agent/runtime/inbox";
import { sendNotice } from "@/agent/runtime/notice";
import { agentRuns, auditLog, conversations, customers, messages, orders, payments, refunds, tenants, webhookEvents } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { cancelOrder } from "@/domain/orders/cancel";
import { listUnfinishedStores } from "@/domain/store/unfinished";
import { createBill } from "@/domain/payments/bill";
import { mockPayments } from "@/integrations/payments/mock";
import { addHours } from "@/lib/time";
import { call, freshStore, openingOf, saveDraft, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

// Run yang dimulai oleh pembayaran, bukan oleh pesan pelanggan.
const { inStore, storeId, say, startRun, tryToStart, readRun, readChat, readApprovals, setMandate, pay } = freshStore();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

const SARI = "Sari Wulandari";
const broken: LlmClient = { generate: () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota")) };

// Sari sudah menulis, dan pesanannya KTH-1016 (Rp107.000) sudah ditagih.
let conversationId = "";
let orderId = "";
let REF = "";
beforeEach(async () => {
  REF = `uji-${randomUUID()}`;
  conversationId = (await say("Halimun satu ya, kirim ke Surabaya", SARI)).conversationId;
  await inStore((tx) => tx.update(messages).set({ answeredAt: new Date() }));
  const order = await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId, name: SARI }));
  orderId = order.id;
  await inStore((tx) =>
    createBill(tx, { tenantId: storeId(), orderId, amountIdr: order.totalIdr, expiresAt: addHours(new Date(), 96), provider: "mock", providerRef: REF, url: "/bayar/uji" }),
  );
});

// Satu kabar dari penyedia. Nomornya unik di seluruh toko, seperti aslinya.
const hear = (id: string, providerRef = REF) => receiveEvent(storeId(), { provider: "mock", eventId: `${id}:${REF}`, kind: "payment", providerRef });
const readOrder = () => inStore(async (tx) => (await tx.select().from(orders).where(eq(orders.id, orderId)))[0]);
const events = () => inStore((tx) => tx.select().from(agentRuns).where(eq(agentRuns.scope, "event")).orderBy(asc(agentRuns.createdAt)));
const inbox = () => inStore((tx) => tx.select().from(webhookEvents));
const activity = async () => (await inStore((tx) => listConversations(tx))).find(({ id }) => id === conversationId);
const start = async () => {
  const run = await tryToStart(conversationId);
  if (!run) throw new Error("Run tidak dibuat.");
  return run;
};
const payUnheard = () => inStore((tx) => tx.update(payments).set({ raw: { mock_status: "paid" } }).where(eq(payments.providerRef, REF))); // Sudah dibayar, tetapi kabarnya belum sampai.
const cancelIt = () => inStore((tx) => cancelOrder(tx, { tenantId: storeId(), orderId, actor: "system", why: "uji" }));
const lastText = async () => (await readChat()).at(-1);

describe("kabar pembayaran", () => {
  it("melunasi pesanannya dan menyiapkan satu tugas untuk agen", async () => {
    expect(await pay(REF)).toEqual([conversationId]);
    expect(await readOrder()).toMatchObject({ status: "paid" });
    expect(await events()).toMatchObject([{ status: "queued", triggerType: "payment_event", orderId, conversationId, goal: "Mengurus pembayaran KTH-1016" }]);
    expect(await inbox()).toMatchObject([{ provider: "mock", eventId: `payment.paid:${REF}`, kind: "payment", attempts: 1, processedAt: expect.any(Date) }]);
  });

  it("yang datang berkali-kali dan bersamaan hanya dikerjakan sekali (E-04)", async () => {
    await payUnheard();
    const event = (id: string) => hear(id);
    const answers = await Promise.all([event("a"), event("a"), event("a"), event("b"), event("c")]);
    expect(answers.flat()).toEqual([conversationId]);
    await event("a");

    expect(await events()).toHaveLength(1);
    expect((await inbox()).map(({ eventId }) => eventId).toSorted()).toEqual(["a", "b", "c"].map((id) => `${id}:${REF}`));
    expect(await inStore((tx) => tx.$count(auditLog, eq(auditLog.action, "order.paid")))).toBe(1);
  });

  it("pelunasan yang dicatat dua kali hanya memberi agen satu tugas", async () => {
    const settle = () => inStore((tx) => settlePayment(tx, { tenantId: storeId(), orderId, now: new Date() }));
    expect(await settle()).toBe(conversationId);
    expect(await settle()).toBeNull();
    expect(await events()).toHaveLength(1);
  });

  it("atas nama penyedia lain tidak menyentuh tagihan ini", async () => {
    await payUnheard();
    expect(await receiveEvent(storeId(), { provider: "xendit", eventId: `lain:${REF}`, kind: "payment", providerRef: REF })).toEqual([]);
    expect(await readOrder()).toMatchObject({ status: "awaiting_payment" });
  });

  it("tidak dipercaya begitu saja: yang belum dibayar menurut penyedianya tetap belum lunas", async () => {
    expect(await hear("palsu")).toEqual([]);
    expect(await readOrder()).toMatchObject({ status: "awaiting_payment" });
    expect(await events()).toEqual([]);
  });

  it("yang nomor rujukannya tidak dikenal ditutup tanpa akibat", async () => {
    expect(await hear("nyasar", "bukan-punya-siapa-siapa")).toEqual([]);
    expect(await inbox()).toMatchObject([{ processedAt: expect.any(Date) }]);
  });

  describe("yang penyedianya sedang tidak bisa ditanya", () => {
    // Umur kabarnya diatur pemilik tabel, karena aplikasinya sendiri tidak boleh mengubah kapan kabar itu datang.
    const setAge = (attempts: number, seconds: number) =>
      owner`update webhook_events set attempts = ${attempts}, created_at = now() - make_interval(secs => ${seconds}) where tenant_id = ${storeId()}`;
    const missOnce = async () => {
      const down = vi.spyOn(mockPayments, "getStatus").mockRejectedValue(new Error("mati"));
      expect(await pay(REF)).toEqual([]);
      expect(await inbox()).toMatchObject([{ attempts: 1, processedAt: null }]);
      return down;
    };

    // Yang dicoba di sini dan yang dicari penyapu harus selalu sama, jadi keduanya diperiksa di setiap baris.
    it.each([
      [1, 1],
      [2, 3],
      [6, 63],
      [11, 2_047],
    ])("sesudah %d kali gagal, dicoba lagi begitu umurnya %d menit", async (attempts, minutes) => {
      await missOnce();
      await setAge(attempts, minutes * 60 - 20);
      expect(await listUnfinishedStores(1_000)).not.toContain(storeId());
      await processInbox(storeId());
      expect(await inbox()).toMatchObject([{ attempts }]);

      await setAge(attempts, minutes * 60 + 1);
      expect(await listUnfinishedStores(1_000)).toContain(storeId());
      await processInbox(storeId());
      expect(await inbox()).toMatchObject([{ attempts: attempts + 1, processedAt: null }]);
    });

    it("berhenti dicoba sesudah dua belas kali, sampai penyedianya mengirim kabar yang sama lagi", async () => {
      const down = await missOnce();
      await setAge(12, 90 * 24 * 3_600);
      expect(await listUnfinishedStores(1_000)).not.toContain(storeId());
      expect(await processInbox(storeId())).toEqual([]);
      down.mockRestore();
      expect(await processInbox(storeId())).toEqual([]);
      expect(await pay(REF)).toEqual([conversationId]);
      expect(await inbox()).toMatchObject([{ attempts: 1, processedAt: expect.any(Date) }]);
    });

    it("yang sudah selesai tidak dibuka lagi oleh kiriman ulangnya", async () => {
      await pay(REF);
      const [before] = await inbox();
      const asked = vi.spyOn(mockPayments, "getStatus");
      expect(await pay(REF)).toEqual([]);
      expect(await inbox()).toEqual([before]);
      expect(asked).not.toHaveBeenCalled();
    });
  });

  it("tokonya dicari dari nomor rujukan, dan hanya di penyedia yang sama", async () => {
    expect(await findStoreOf({ provider: "mock", providerRef: REF })).toBe(storeId());
    expect(await findStoreOf({ provider: "xendit", providerRef: REF })).toBeNull();
    expect(await findStoreOf({ provider: "mock", providerRef: "tidak-ada" })).toBeNull();
  });
});

describe("run peristiwa", () => {
  it("dimulai dengan kejadiannya, pesanannya, dan chat sebelumnya", async () => {
    await pay(REF);
    const llm = script({ calls: [send("Pembayaran Rp107.000 sudah kami terima, Kak.")] });
    const run = await start();
    await work(run, llm);

    const opening = openingOf(llm);
    expect(opening).toContain('<pemicu jenis="payment_event">\n<kejadian>Penyedia pembayaran memastikan KTH-1016 sudah lunas.</kejadian>');
    expect(opening).toContain('"order_code":"KTH-1016"');
    expect(opening).toContain('Pelanggan: "Halimun satu ya, kirim ke Surabaya"');
    expect(opening).not.toContain("<pesan_pelanggan>");
    expect(await readRun(run)).toMatchObject({ status: "completed", mandateVersion: 1, resultSummary: "Selesai." });
    expect(await lastText()).toMatchObject({ sender: "agent", body: "Pembayaran Rp107.000 sudah kami terima, Kak." });
  });

  it("hanya bisa menyentuh pesanannya sendiri (INV-06)", async () => {
    await pay(REF);
    const run = await start();
    // KTH-1007 juga milik Sari, tetapi bukan pesanan yang memicu run ini.
    await work(run, script({ calls: [call("check_payment_status", { order_code: "KTH-1007" }), call("check_payment_status", { order_code: "KTH-1016" })] }));
    const results = (await readRun(run)).steps.flatMap((step) => (step.type === "tool_result" ? [step.payload] : []));
    expect(results).toMatchObject([{ ok: false, error: { code: "UNKNOWN_ORDER" } }, { ok: true, data: { order_code: "KTH-1016", payment: "paid" } }]);
  });

  it("diingatkan sekali bila lupa mengabari pelanggan", async () => {
    await pay(REF);
    const run = await start();
    const llm = script({ text: "Sudah lunas." }, { text: "Memang tidak perlu dikabari." });
    await work(run, llm);
    expect(llm.seen[1]?.messages.at(-1)).toMatchObject({ role: "user", text: expect.stringContaining("Pelanggan belum kamu kabari") });
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: "Memang tidak perlu dikabari." });
  });

  it("menunggu run yang sedang membalas pelanggan, lalu berjalan sesudahnya", async () => {
    const customerRun = await startRun("Sudah kubayar ya", SARI);
    await pay(REF);
    expect((await start()).runId).toBe(customerRun.runId);
    await work(customerRun, script({ calls: [send("Siap, kucek ya Kak.")] }));
    const next = await start();
    expect(await readRun(next)).toMatchObject({ scope: "event", status: "running" });
  });

  it("tidak mengambil pesan yang datang selagi ia bekerja; pesan itu dijawab run berikutnya", async () => {
    await pay(REF);
    const run = await start();
    await work(run, script(async () => {
      await say("Kapan dikirim?", SARI);
      return { calls: [send("Pembayarannya sudah kami terima, Kak.")] };
    }));
    expect(await readRun(run)).toMatchObject({ status: "completed" });
    const next = script({ calls: [send("Sebentar lagi, Kak.")] });
    await work(await start(), next);
    expect(openingOf(next)).toContain("<pesan_pelanggan>Kapan dikirim?</pesan_pelanggan>");
  });

  it("tetap berjalan untuk pelanggan yang diblokir, karena uangnya sudah diterima", async () => {
    await pay(REF);
    await inStore((tx) => tx.update(customers).set({ isBlocked: true }).where(eq(customers.displayName, SARI)));
    const run = await start();
    await work(run, script({ calls: [send("Sudah kami terima.")] }));
    expect((await readRun(run)).steps.find((step) => step.type === "tool_result")?.payload).toMatchObject({ ok: false, error: { code: "POLICY_DENIED" } });
  });

  it("yang sudah beres ditutup tanpa memanggil AI", async () => {
    await pay(REF);
    await inStore(async (tx) => {
      const [payment] = await tx.select().from(payments).where(eq(payments.providerRef, REF));
      await tx.insert(refunds).values({ tenantId: storeId(), paymentId: payment?.id ?? "", amountIdr: 107_000, items: [], reason: "uji", providerRef: "r" });
      await tx.update(orders).set({ status: "refunded" }).where(eq(orders.id, orderId));
    });
    expect(await tryToStart(conversationId)).toBeNull();
    expect(await events()).toMatchObject([{ status: "completed", resultSummary: "Sudah beres sebelum sempat dikerjakan." }]);
  });

  it("ikut memakai jatah run harian", async () => {
    await pay(REF);
    const runs = await inStore((tx) => tx.$count(agentRuns, eq(agentRuns.status, "queued")));
    expect(runs).toBe(1);
    await setMandate({ breaker: { ...DEFAULT_MANDATE.breaker, runs_per_day: 0 } });
    expect(await tryToStart(conversationId)).toBeNull();
    expect(await inStore((tx) => tx.select({ isPaused: tenants.agentPaused }).from(tenants))).toEqual([{ isPaused: true }]);
    expect(await events()).toMatchObject([{ status: "queued" }]); // Dikerjakan begitu agennya dinyalakan lagi.
  });
});

describe("uang yang masuk sesudah pesanannya batal", () => {
  it("diceritakan ke agen apa adanya", async () => {
    await payUnheard();
    await cancelIt();
    expect(await hear("telat")).toEqual([conversationId]);
    expect(await readOrder()).toMatchObject({ status: "cancelled" });
    const llm = script({ calls: [send("Kucek dulu ya, Kak.")] });
    await work(await start(), llm);
    expect(openingOf(llm)).toContain("Pembayaran KTH-1016 baru masuk, padahal pesanannya sudah dibatalkan.");
  });

  it("yang diketahui saat agen mengecek juga diurus sesudahnya", async () => {
    const run = await startRun("Aku sudah transfer lho", SARI);
    await payUnheard();
    await cancelIt();
    await work(run, script({ calls: [call("check_payment_status", { order_code: "KTH-1016" })] }, { calls: [send("Sudah masuk, Kak.")] }));
    const result = (await readRun(run)).steps.find((step) => step.type === "tool_result")?.payload;
    expect(result).toMatchObject({ ok: true, data: { payment: "paid", note: expect.stringContaining("Ajukan issue_refund") } });
    expect(await events()).toMatchObject([{ status: "queued", orderId }]);
  });
});

describe("yang dihentikan atau gagal", () => {
  it("Jeda di tengah jalan membuatnya antre lagi, dan dilanjutkan sesudah dinyalakan (E-06)", async () => {
    await pay(REF);
    const run = await start();
    await work(run, script(async () => {
      await pauseAgent(storeId());
      return { calls: [send("Sudah kami terima, Kak.")] };
    }));
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: "toko dijeda pemilik" });
    expect((await events()).map(({ status }) => status)).toEqual(["cancelled", "queued"]);
    expect(await activity()).toMatchObject({ activity: "idle" });
    expect(await tryToStart(conversationId)).toBeNull();

    expect(await resumeAgent(storeId())).toEqual([conversationId]);
    await work(await start(), script({ calls: [send("Sudah kami terima, Kak.")] }));
    expect((await events()).map(({ status }) => status)).toEqual(["cancelled", "completed"]);
  });

  it("selama percakapannya di tangan pemilik, peristiwanya menunggu; balasan pemilik sebelum run mulai tidak membatalkannya", async () => {
    const ref = { tenantId: storeId(), conversationId };
    await pay(REF);
    await takeOver(ref);
    expect(await tryToStart(conversationId)).toBeNull();
    await inStore((tx) => tx.insert(messages).values({ tenantId: storeId(), conversationId, sender: "owner", body: "Halo, saya Rina.", createdAt: new Date() }));
    await release(ref);
    const run = await start();
    await work(run, script({ calls: [send("Sudah kami terima, Kak.")] }));
    expect(await readRun(run)).toMatchObject({ status: "completed" });
  });

  it("tidak dicoba lebih dari tiga kali tanpa diminta", async () => {
    await pay(REF);
    for (let round = 0; round < 3; round += 1) {
      const run = await start();
      await work(run, script(async () => {
        await pauseAgent(storeId());
        return { text: "?" };
      }));
      await resumeAgent(storeId());
    }
    expect((await events()).map(({ status }) => status)).toEqual(["cancelled", "cancelled", "cancelled"]);
    expect(await activity()).toMatchObject({ activity: "stuck" });

    await retry({ tenantId: storeId(), conversationId }); // Diminta pemilik, jadi hitungannya tidak berlaku.
    expect((await events()).map(({ status }) => status)).toEqual(["cancelled", "cancelled", "cancelled", "queued"]);
  });

  it("kegagalan AI tidak menghapus pelunasannya, pelanggan tetap dikabari, dan pemilik bisa mencoba lagi", async () => {
    await pay(REF);
    const run = await start();
    await work(run, broken);
    expect(await readRun(run)).toMatchObject({ status: "failed", error: "jatah AI hari ini sudah habis" });
    expect(await readOrder()).toMatchObject({ status: "paid" });
    expect(await lastText()).toMatchObject({ sender: "system", body: "Pembayaran untuk KTH-1016 sudah kami terima, Kak. Pesanannya sedang disiapkan." });
    expect(await activity()).toMatchObject({ activity: "stuck", isAbandoned: false });

    await retry({ tenantId: storeId(), conversationId });
    expect(await activity()).toMatchObject({ activity: "working" });
    await work(await start(), script({ calls: [call("book_courier", { order_code: "KTH-1016" })] }, { calls: [send("Sudah kami terima, Kak.")] }));
    expect(await activity()).toMatchObject({ activity: "idle" });
  });

  it("yang menunggu restu mengabari pelanggan soal uangnya, bukan meminta maaf, dan kartunya tidak mengutip pesan lama", async () => {
    await setMandate({ autonomy_level: "pantau" });
    await pay(REF);
    const run = await start();
    await work(run, script({ calls: [call("ask_owner", { question: "Boleh dikirim besok?" })] }));
    expect(await readApprovals()).toMatchObject([{ status: "pending", card: { quote: null } }]);
    // Di tingkat Pantau tidak ada pesan yang keluar tanpa dibaca pemilik.
    expect((await readChat()).filter(({ sender }) => sender !== "customer")).toEqual([]);
    await withdrawApprovals(storeId(), addHours(new Date(), 2));
    expect(await activity()).toMatchObject({ activity: "stuck" });
  });

  it("di tingkat Mandat kabar itu dikirim, dan tidak diulang saat waktu restunya habis", async () => {
    await pay(REF);
    await work(await start(), script({ calls: [call("ask_owner", { question: "Boleh dikirim besok?" })] }));
    const expected = { sender: "system", body: "Pembayaran untuk KTH-1016 sudah kami terima, Kak. Pesanannya sedang disiapkan." };
    expect(await lastText()).toMatchObject(expected);
    await withdrawApprovals(storeId(), addHours(new Date(), 2));
    expect((await readChat()).filter(({ sender }) => sender === "system")).toMatchObject([expected]);
    expect(await events()).toMatchObject([{ status: "cancelled", error: "waktu restu habis" }]);
  });

  it("kabar tetapnya menyebut pesanan yang sudah dibatalkan", async () => {
    await inStore((tx) => tx.update(payments).set({ raw: { mock_status: "paid" } }).where(eq(payments.providerRef, REF)));
    await cancelIt();
    await hear("telat");
    await work(await start(), broken);
    expect((await lastText())?.body).toContain("tetapi pesanannya sudah dibatalkan");
  });
});

it("kalimat sistem yang sama tidak dikirim dua kali berturut-turut", async () => {
  const notice = { tenantId: storeId(), conversationId, runId: null, text: "Sebentar ya, Kak." };
  for (let time = 0; time < 2; time += 1) expect(await inStore((tx) => sendNotice(tx, notice))).toBe(true);
  expect((await readChat()).filter(({ sender }) => sender === "system")).toHaveLength(1);
});

it("pesanan yang belum punya percakapan dibukakan satu", async () => {
  const lia = await inStore(async (tx) => (await tx.select().from(orders).where(eq(orders.code, "KTH-1011")))[0]);
  const opened = await inStore((tx) => settlePayment(tx, { tenantId: storeId(), orderId: lia?.id ?? "", now: new Date() }));
  const [conversation] = await inStore((tx) => tx.select().from(conversations).where(eq(conversations.id, opened ?? "")));
  expect(conversation).toMatchObject({ customerId: lia?.customerId, status: "agent", lastCustomerMessageAt: null });
  expect(await inStore((tx) => tx.$count(agentRuns, and(eq(agentRuns.orderId, lia?.id ?? ""), eq(agentRuns.status, "queued"))))).toBe(1);
});
