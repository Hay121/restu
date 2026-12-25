import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { DEFAULT_ACTIONS } from "@/agent/policy/mandate";
import { closeOldBills } from "@/agent/runtime/bills";
import { startMission } from "@/agent/runtime/missions";
import { simulateStep } from "@/agent/runtime/simulate";
import { confirmPaymentManually } from "@/agent/tools/confirm-payment-manually";
import type { RunContext } from "@/agent/tools/tool";
import { agentRuns, customers, files, orders, payments, products, refunds, type TransferProof } from "@/db/schema";
import { cancelOrder } from "@/domain/orders/cancel";
import { readOrder } from "@/domain/orders/detail";
import { paySimulatedBill } from "@/domain/payments/simulate";
import { ProviderError } from "@/integrations/errors";
import { mockPayments } from "@/integrations/payments/mock";
import { xenditPayments } from "@/integrations/payments/xendit";
import { mockShipping } from "@/integrations/shipping/mock";
import { call, freshStore, openingOf, readOrderByCode, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, startRun, tryToStart, readRun, readApprovals, resultsOf, decide, setMandate } = freshStore();
const FAJAR = "Fajar Nugroho"; // Belum membayar KTH-1014, Rp141.000: 1 Halimun dan 2 Keripik.
const CODE = "KTH-1014";
const confirm = (code = CODE) => call("confirm_payment_manually", { order_code: code });
const INSIST = script({ calls: [confirm()] }, { calls: [send("Pembayarannya sudah kami terima, Kak.")] });

const READING: TransferProof = { isProof: true, amountIdr: 141_000, sentAt: "2026-12-26T03:12:00.000Z", reference: "CTH123456789" };
const pictureOf = (reading?: TransferProof) => ({ kind: "transfer_proof" as const, name: "bukti.png", mime: "image/png", content: Buffer.from("gambar"), meta: { reading } });

const readState = (code = CODE) =>
  inStore(async (tx) => {
    const order = await readOrderByCode(tx, code);
    const [bill] = await tx.select().from(payments).where(eq(payments.orderId, order.id));
    const [halimun] = await tx.select().from(products).where(eq(products.sku, "KTH-HLM-200"));
    const [customer] = await tx.select().from(customers).where(eq(customers.id, order.customerId));
    return { order: order.status, bill, stock: halimun?.stock ?? 0, reserved: halimun?.reserved ?? 0, spentIdr: customer?.totalSpentIdr ?? 0 };
  });
const outcomeOf = async (run: Parameters<typeof readRun>[0]) => {
  const step = (await readRun(run)).steps.findLast((one) => one.type === "tool_result" && one.toolName !== "send_customer_message");
  return step?.type === "tool_result" ? step.payload : null;
};
async function insist() {
  const run = await startRun("Beneran udah kak, coba cek lagi.", FAJAR);
  await work(run, INSIST);
  return run;
}
async function insistAndApprove() {
  const run = await insist();
  await decide({ kind: "approve" });
  await work(run, INSIST);
  return run;
}

describe("pelanggan yakin sudah transfer, padahal penyedianya belum mencatat", () => {
  it("pemilik ditanya, dengan kata penyedianya dan isi gambarnya berdampingan", async () => {
    const run = await startRun("Beneran udah kak, coba cek lagi.", FAJAR, pictureOf(READING));
    await work(run, INSIST);
    const [file] = await inStore((tx) => tx.select().from(files));
    const [card, ...others] = await readApprovals();
    expect(others).toEqual([]);
    expect(card).toMatchObject({ status: "pending", toolName: "confirm_payment_manually", ruleId: "MND-PAY", policyReason: expect.stringContaining("mutasi rekening") });
    expect(card?.card).toEqual({
      title: "Tandai KTH-1014 lunas",
      button: "Tandai lunas",
      risk: "tinggi",
      undo: expect.stringMatching(/^Tidak bisa dibatalkan/),
      impact: [
        { label: "Barang", after: "2 Keripik Talas 150 g, 1 Kopi Arabika Halimun 200 g" },
        { label: "Total", after: "Rp141.000" },
        { label: "Status bayar", before: "Belum dibayar menurut penyedianya", after: "Lunas menurutmu" },
        { label: "Tautan bayar", after: "Ditutup, supaya tidak dibayar dua kali" },
      ],
      evidence: [expect.stringMatching(/^Fajar Nugroho: /), "Ditagih 26 jam lalu"],
      picture: { url: `/api/files/${file?.id}`, caption: "Tertulis Rp141.000, sama dengan totalnya, 26 Des 2026, 10.12 WIB, nomor CTH123456789" },
      quote: "Beneran udah kak, coba cek lagi.",
      form: null,
    });
    expect((await readState()).order).toBe("awaiting_payment");
  });

  it.each<[string, TransferProof | undefined, string]>([
    ["nominalnya berbeda", { ...READING, amountIdr: 14_100, sentAt: null, reference: null }, "Tertulis Rp14.100, berbeda dari totalnya"],
    ["nominalnya tidak terbaca", { ...READING, amountIdr: null, reference: null }, "Nominalnya tidak terbaca, 26 Des 2026, 10.12 WIB"],
    ["bukan bukti transfer", { isProof: false, amountIdr: null, sentAt: null, reference: null }, "Menurut AI, ini bukan bukti transfer"],
    ["belum dibaca", undefined, "Isinya belum dibaca AI"],
  ])("gambar yang %s disebut apa adanya", async (_case, reading, caption) => {
    await work(await startRun("Beneran udah kak", FAJAR, pictureOf(reading)), INSIST);
    expect((await readApprovals())[0]?.card.picture?.caption).toBe(caption);
  });

  it("gambar yang lebih tua dari tagihannya disebut begitu, ke agen dan ke pemilik", async () => {
    const run = await startRun("Beneran udah kak", FAJAR, pictureOf(READING));
    await owner`update files set created_at = now() - interval '2 days' where tenant_id = ${storeId()}`;
    await work(run, script({ calls: [call("read_transfer_proof", { order_code: CODE })] }, { calls: [confirm()] }));
    expect(await outcomeOf(run)).toMatchObject({ ok: true, data: { matches_total: false, note: expect.stringMatching(/^Gambar ini dikirim sebelum KTH-1014 ditagih/) } });
    expect((await readApprovals())[0]?.card.picture?.caption).toMatch(/^Dikirim sebelum pesanan ini ditagih, .*Tertulis Rp141\.000/);
  });

  it("tagihannya lewat waktu selagi kartunya menunggu: pesanannya baru batal sesudah pemilik memutuskan", async () => {
    const run = await insist();
    await inStore((tx) => tx.update(orders).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(orders.code, CODE)));
    await closeOldBills(storeId());
    expect((await readState()).order).toBe("awaiting_payment");
    await decide({ kind: "reject" });
    await work(run, INSIST);
    await closeOldBills(storeId());
    expect((await readState()).order).toBe("cancelled");
  });

  it("tagihannya lewat waktu sesudah direstui, sebelum agennya sempat mencatat: tetap menjadi lunas", async () => {
    const run = await insist();
    await inStore((tx) => tx.update(orders).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(orders.code, CODE)));
    await decide({ kind: "approve" });
    await closeOldBills(storeId());
    await work(run, INSIST);
    expect((await readState()).order).toBe("paid");
  });

  // Satu perintah bisa memuat beberapa pesanan, dan kartu misi tidak menahan urusan pembayarannya.
  it("di misi, pesanan yang telanjur dibayar tidak menghentikan sisa pekerjaannya", async () => {
    const run = await startMission(storeId(), "KTH-1014 dan KTH-1012 sudah masuk ke rekeningku, tandai lunas.");
    const llm = script({ calls: [confirm()] }, { calls: [confirm("KTH-1012")] }, { text: "Selesai." });
    await work(run, llm);
    await simulateStep(storeId(), { orderCode: CODE, step: "pay" });
    await withdrawApprovals(storeId());
    expect(await readApprovals()).toMatchObject([{ status: "pending" }]);
    await decide({ kind: "approve" });
    await work(run, llm);
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", args: { order_code: "KTH-1012" } });
  });

  it("dibayar lewat tautannya selagi kartunya menunggu: kartunya ditarik, dan pesanannya langsung diurus", async () => {
    const run = await insist();
    await withdrawApprovals(storeId());
    expect(await readApprovals()).toMatchObject([{ status: "pending" }]);

    const [conversationId = ""] = await simulateStep(storeId(), { orderCode: CODE, step: "pay" });
    await withdrawApprovals(storeId());
    expect(await readApprovals()).toMatchObject([{ status: "cancelled", decidedVia: null }]);
    expect(await readRun(run)).toMatchObject({ status: "cancelled", error: "tagihannya sudah tidak menunggu dibayar" });
    const next = await tryToStart(conversationId);
    expect(await readRun(next ?? run)).toMatchObject({ triggerType: "payment_event", status: "running" });
  });

  it("sesudah direstui: tautannya ditutup, lalu lunas dengan restunya tercatat", async () => {
    const close = vi.spyOn(mockPayments, "close");
    const before = await readState();
    const run = await insistAndApprove();
    expect(close).toHaveBeenCalledTimes(1);

    const [card] = await readApprovals();
    expect(card?.card).not.toHaveProperty("picture");
    const after = await readState();
    expect(after).toMatchObject({ order: "paid", bill: { status: "paid", approvalId: card?.id, linkClosedAt: expect.any(Date), paidAt: expect.any(Date) } });
    expect([after.stock - before.stock, after.reserved - before.reserved, after.spentIdr - before.spentIdr]).toEqual([-1, -1, 141_000]);
    expect(await outcomeOf(run)).toEqual({
      ok: true,
      data: { simulated: true, order_code: CODE, payment: "paid", total_idr: 141_000, note: expect.stringContaining("pembayarannya sudah diterima") },
    });
    const detail = await inStore((tx) => readOrder(tx, CODE));
    expect(detail?.payment).toMatchObject({ status: "paid", isManual: true });
    expect(detail?.timeline.at(-1)).toMatchObject({ text: "Pesanan KTH-1014 lunas Rp141.000, dicatat manual", actor: "agent", isApproved: true });
  });

  it("kurirnya lalu diurus seperti pembayaran lain, dan agen tahu siapa yang memastikannya", async () => {
    const { conversationId } = await readRun(await insistAndApprove());
    const next = await tryToStart(conversationId ?? "");
    if (!next) throw new Error("Pembayarannya tidak menjadi tugas agen.");
    const llm = script();
    await work(next, llm);
    expect(openingOf(llm)).toContain('<pemicu jenis="payment_event">\n<kejadian>Pemilik sudah memastikan uang KTH-1014 masuk ke rekeningnya.</kejadian>');
  });

  it("ditolak: tidak ada yang berubah, dan permintaan berikutnya menyebut penolakannya", async () => {
    const close = vi.spyOn(mockPayments, "close");
    const before = await readState();
    const run = await insist();
    await decide({ kind: "reject", note: "Belum ada di mutasi" });
    await work(run, INSIST);
    expect(await outcomeOf(run)).toMatchObject({ ok: false, error: { code: "REJECTED_BY_OWNER", message: expect.stringContaining("Belum ada di mutasi") } });
    expect(await readState()).toEqual(before);
    expect(close).not.toHaveBeenCalled();

    await insist();
    expect((await readApprovals())[0]?.card.evidence).toContain("Permintaan yang sama sudah pernah kamu tolak 1 kali");
  });

  // Kalau tidak, pemilik mengira sudah pernah menolak sesuatu yang belum pernah ia tolak.
  it("penolakan untuk aksi lain, dan permintaan yang disetujui tetapi gagal dikerjakan, tidak disebut penolakan", async () => {
    await setMandate({ actions: { ...DEFAULT_ACTIONS, cancel_order: "ask" } });
    const cancelling = await startRun("Batalin aja deh kak", FAJAR);
    const askToCancel = script({ calls: [call("cancel_order", { order_code: CODE })] }, { calls: [send("Pesanannya tetap kami simpan ya, Kak.")] });
    await work(cancelling, askToCancel);
    await decide({ kind: "reject" });
    await work(cancelling, askToCancel);

    vi.spyOn(mockPayments, "close").mockRejectedValue(new ProviderError("mock", "unavailable", "MATI"));
    await insistAndApprove();
    await insist();
    const cards = await readApprovals();
    expect(cards.map(({ toolName, status }) => [toolName, status])).toEqual([["confirm_payment_manually", "pending"], ["confirm_payment_manually", "approved"], ["cancel_order", "rejected"]]);
    expect(cards[0]?.card.evidence).toEqual([expect.stringMatching(/^Fajar Nugroho: /), "Ditagih 26 jam lalu"]);
  });

  it("pemilik tidak ditanya bila penyedianya ternyata sudah menerima uangnya", async () => {
    await inStore(async (tx) => paySimulatedBill(tx, (await readState()).bill?.providerRef ?? ""));
    const run = await insist();
    expect(await outcomeOf(run)).toMatchObject({ ok: false, error: { code: "POLICY_DENIED", message: expect.stringContaining("check_payment_status") } });
    expect(await readApprovals()).toEqual([]);
  });

  it("dibayar lewat tautannya tepat sebelum ditutup: yang memastikan tetap penyedianya, bukan pemilik", async () => {
    const run = await insist();
    await decide({ kind: "approve" });
    vi.spyOn(mockPayments, "close").mockResolvedValue("paid");
    await work(run, INSIST);
    expect(await readState()).toMatchObject({ order: "paid", bill: { status: "paid", approvalId: null } });
  });

  it("tautannya belum bisa ditutup: belum dicatat lunas, karena pelanggannya masih bisa membayar lagi", async () => {
    const run = await insist();
    await decide({ kind: "approve" });
    vi.spyOn(mockPayments, "close").mockRejectedValue(new ProviderError("mock", "unavailable", "MATI"));
    await work(run, INSIST);
    expect(await outcomeOf(run)).toMatchObject({ ok: false, error: { code: "PROVIDER_UNAVAILABLE" } });
    expect(await readState()).toMatchObject({ order: "awaiting_payment", bill: { status: "pending", approvalId: null } });
  });

  it("pesanannya batal selagi tautannya ditutup: restunya tidak menghidupkannya lagi", async () => {
    const run = await insist();
    await decide({ kind: "approve" });
    vi.spyOn(mockPayments, "close").mockImplementation(async () => {
      await inStore(async (tx) => cancelOrder(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, CODE)).id, actor: "system", why: "untuk tes" }));
      return "closed";
    });
    await work(run, INSIST);
    expect(await outcomeOf(run)).toMatchObject({ ok: false, error: { code: "STALE" } });
    expect(await readState()).toMatchObject({ order: "cancelled", bill: { status: "expired", approvalId: null, paidAt: null } });
  });
});

it("tagihan di penyedia sungguhan ditutup di sana, dan pelunasannya tidak disebut simulasi", async () => {
  await inStore((tx) => tx.update(payments).set({ provider: "xendit" }).where(eq(payments.status, "pending")));
  vi.spyOn(xenditPayments, "getStatus").mockResolvedValue("pending");
  const close = vi.spyOn(xenditPayments, "close").mockResolvedValue("closed");
  const outcome = await outcomeOf(await insistAndApprove());
  expect(close).toHaveBeenCalledTimes(1);
  expect(outcome).toMatchObject({ ok: true, data: { order_code: CODE, payment: "paid" } });
  expect(outcome).not.toHaveProperty("data.simulated");
});

it.each([
  ["yang sudah dibayar", "Mbak Intan", "KTH-1015", "NO_OPEN_BILL"],
  ["milik pelanggan lain (INV-06)", "Mbak Intan", CODE, "UNKNOWN_ORDER"],
])("pesanan %s tidak pernah sampai ke pemilik", async (_case, customer, code, expected) => {
  const run = await startRun("udah aku transfer", customer);
  await work(run, script({ calls: [confirm(code)] }));
  expect((await resultsOf(run))[0]).toEqual({ tool: "confirm_payment_manually", code: expected });
  expect(await readApprovals()).toEqual([]);
});

it("tanpa restu tidak pernah dilunasi, walau pagar di depannya terlewat (INV-05)", async () => {
  const attempt = inStore(async (tx) => {
    const input = { reason: "Untuk tes.", order_code: CODE };
    const order = await readOrderByCode(tx, CODE);
    const ctx = { tenantId: storeId(), serving: { conversationId: "", customerId: order.customerId }, orderId: null, approvalId: null, now: new Date() } as unknown as RunContext;
    const facts = await confirmPaymentManually.load?.(tx, input, { ...ctx, serving: null });
    return confirmPaymentManually.run(tx, { input, facts, external: "closed", ctx });
  });
  await expect(attempt).rejects.toThrow("sesudah direstui");
  expect((await readState()).order).toBe("awaiting_payment");
});

it("restu hanya bisa menempel di tagihan yang lunas", async () => {
  await insist();
  const [card] = await readApprovals();
  const attempt = inStore((tx) => tx.update(payments).set({ approvalId: card?.id }).where(eq(payments.status, "pending")));
  await expect(attempt).rejects.toMatchObject({ cause: { constraint_name: "payments_approval_needs_paid" } });
});

// Uangnya tidak pernah ada di penyedia pembayaran. Pemilik yang mengirimnya kembali, dan Restu mengurus sisanya.
describe("mengembalikan uang yang dulu masuk ke rekening pemilik", () => {
  const readRefunds = () => inStore((tx) => tx.select().from(refunds));
  async function askForMoney(args: object = {}) {
    const run = await startRun("Uangku balikin aja deh kak", FAJAR);
    const llm = script({ calls: [call("issue_refund", { order_code: CODE, ...args })] }, { calls: [send("Dananya dikirim pemilik lewat transfer ya, Kak.")] });
    await work(run, llm);
    return { run, approve: async () => (await decide({ kind: "approve" }), await work(run, llm)) };
  }
  // Pembayarannya menunggu diurus agen sebelum pesan pelanggan yang berikutnya.
  async function shipIt(book: boolean) {
    const next = await tryToStart((await readRun(await insistAndApprove())).conversationId ?? "");
    if (!next) throw new Error("Pembayarannya tidak menjadi tugas agen.");
    await work(next, script(...(book ? [{ calls: [call("book_courier", { order_code: CODE })] }] : []), { calls: [send("Pesanannya sedang disiapkan, Kak.", book ? { tracking_for: CODE } : {})] }));
  }

  it("selalu lewat kartu, berapa pun batas otomatisnya, dan kartunya menyebut siapa yang mengirim uangnya", async () => {
    await setMandate({ refund: { auto_max_idr: 500_000 } });
    await shipIt(false);
    await askForMoney();
    const [card] = await readApprovals();
    expect(card).toMatchObject({ status: "pending", toolName: "issue_refund", ruleId: "MND-RFND", policyReason: expect.stringContaining("rekening pemilik") });
    expect(card?.card).toMatchObject({ title: "Kembalikan Rp141.000 untuk pesanan KTH-1014", button: "Catat refund" });
    expect(card?.card.impact).toContainEqual({ label: "Cara mengirimnya", after: "Kamu transfer sendiri dari rekeningmu. Restu hanya mencatatnya" });
  });

  it("sesudah direstui: penyedianya tidak dipanggil, kurirnya batal, barangnya kembali ke stok, dan pesanannya ditutup", async () => {
    const before = await readState();
    await shipIt(true);
    expect((await readState()).order).toBe("processing");
    const refund = vi.spyOn(mockPayments, "refund"), cancel = vi.spyOn(mockShipping, "cancel");
    const { run, approve } = await askForMoney();
    await approve();

    expect(refund).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
    const after = await readState();
    expect(after).toMatchObject({ order: "refunded", bill: { refundedIdr: 141_000 }, stock: before.stock, spentIdr: before.spentIdr });
    const [card] = await readApprovals();
    expect(await readRefunds()).toMatchObject([{ amountIdr: 141_000, status: "succeeded", approvalId: card?.id, providerRef: `manual:${after.bill?.id}` }]);
    expect(await outcomeOf(run)).toEqual({ ok: true, data: { order_code: CODE, refunded_idr: 141_000, note: expect.stringMatching(/pemilik .*transfer/) } });

    // Restu hanya mencatatnya, jadi percakapan berikutnya pun tidak boleh menyebutnya sudah kembali.
    const later = await startRun("Refund-nya mana kak, belum masuk", FAJAR);
    const llm = script({ calls: [call("get_customer_context"), call("check_payment_status", { order_code: CODE })] }, { calls: [call("issue_refund", { order_code: CODE })] }, { calls: [send("Aku tanyakan dulu ya, Kak.")] });
    await work(later, llm);
    const answers = JSON.stringify((await readRun(later)).steps.filter(({ type }) => type === "tool_result"));
    expect(answers.match(/pemilik yang mengirimnya sendiri lewat transfer/g)).toHaveLength(3);
    expect(answers).not.toMatch(/sudah (pernah )?dikembalikan/);
  });

  it("sebagian barangnya: kurirnya tetap menjemput, dan nominalnya yang dipilih pemilik", async () => {
    await shipIt(true);
    const cancel = vi.spyOn(mockShipping, "cancel");
    const run = await startRun("Keripiknya satu aja kak", FAJAR);
    const llm = script({ calls: [call("issue_refund", { order_code: CODE, items: [{ sku: "KTH-KTL-150", qty: 1 }] })] }, { calls: [send("Dananya dikirim pemilik lewat transfer ya, Kak.")] });
    await work(run, llm);
    await decide({ kind: "approve", value: 20_000 });
    await work(run, llm);
    expect(cancel).not.toHaveBeenCalled();
    expect(await readState()).toMatchObject({ order: "processing", bill: { refundedIdr: 20_000 } });
  });
});

describe("diperintahkan pemilik sendiri", () => {
  const command = () => startMission(storeId(), "Uang KTH-1014 sudah masuk ke rekeningku, tandai lunas.");

  it("tetap lewat kartu, yang menyebut pelanggannya", async () => {
    const run = await command();
    const llm = script({ calls: [confirm()] });
    await work(run, llm);
    const [card] = await readApprovals();
    expect(card).toMatchObject({ status: "pending", ruleId: "MND-PAY" });
    expect(card?.card.impact[0]).toEqual({ label: "Pelanggan", after: FAJAR });
    expect(card?.card.quote).toBe("Uang KTH-1014 sudah masuk ke rekeningku, tandai lunas.");

    await decide({ kind: "approve" });
    await work(run, llm);
    expect(await outcomeOf(run)).toMatchObject({ ok: true, data: { payment: "paid", note: expect.stringContaining("laporanmu") } });
    expect(await readState()).toMatchObject({ order: "paid", bill: { approvalId: card?.id } });
    const isWaiting = and(eq(agentRuns.status, "queued"), eq(agentRuns.triggerType, "payment_event"), sql`${agentRuns.goal} like ${`%${CODE}`}`);
    expect(await inStore((tx) => tx.$count(agentRuns, isWaiting))).toBe(1);
  });
});
