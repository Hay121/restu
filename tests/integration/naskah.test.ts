import { asc, desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoScript } from "@/agent/llm/demo-script";
import { DEFAULT_ACTIONS } from "@/agent/policy/mandate";
import type { RunRef } from "@/agent/runtime/history";
import { listMissions } from "@/agent/console/missions";
import { receiveEvent } from "@/agent/runtime/inbox";
import { startMission } from "@/agent/runtime/missions";
import { simulateStep } from "@/agent/runtime/simulate";
import { workOn } from "@/agent/runtime/triggers";
import { GET as openReceipt } from "@/app/kuitansi/[token]/route";
import { conversations, customers, files, messages, orders, payments, products, refunds, scheduledJobs, shipments, type BulkMessage } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { makeSampleProof } from "@/domain/demo/sample-proof";
import { MISSION_TEMPLATES, SCENARIOS } from "@/domain/demo/scenarios";
import { saveStockFile } from "@/domain/files/stock-file";
import { cancelOrder } from "@/domain/orders/cancel";
import { moveSimulatedParcel } from "@/domain/shipping/simulate";
import { ProviderError } from "@/integrations/errors";
import { mockPayments } from "@/integrations/payments/mock";
import { formatWib } from "@/lib/time";
import { readPdf } from "../unit/pdf-text";
import { freshStore, readOrderByCode, work } from "./agent-helpers";

// Demo tanpa AI harus tetap jujur: apa pun keputusan pemilik, ceritanya berlanjut mengikuti keputusan itu.
const { inStore, storeId, say, startRun, tryToStart, readRun, readChat, readApprovals, setMandate, decide, pay } = freshStore();
const scenario = (wanted: number) => SCENARIOS.find(({ number }) => number === wanted) ?? SCENARIOS[0];

async function play(wanted: number) {
  const { text, customer } = scenario(wanted);
  const run = await startRun(text, customer);
  await work(run, demoScript);
  return run;
}
const statusOf = async (run: RunRef) => (await readRun(run)).status;
const latestOrder = async () => (await inStore((tx) => tx.select().from(orders).orderBy(desc(orders.createdAt)).limit(1)))[0];
const lastMessage = async () => (await readChat()).at(-1);

// Memutuskan semua kartu sampai agennya selesai. Hasilnya judul kartu menurut urutan munculnya.
async function approveAll(run: RunRef) {
  const titles: string[] = [];
  while ((await statusOf(run)) === "waiting_approval" && titles.length < 9) {
    titles.push((await readApprovals())[0]?.card.title ?? "");
    await decide({ kind: "approve" });
    await work(run, demoScript);
  }
  return titles;
}

describe("skenario 3: sesudah pelanggan membayar", () => {
  // Pesanan Sari dari skenario 1 sudah ditagih, lalu ia membayar.
  async function buyAndPay() {
    const first = await play(1);
    const { conversationId } = await readRun(first);
    const [bill] = await inStore((tx) => tx.select().from(payments).orderBy(desc(payments.createdAt)).limit(1));
    expect(await pay(bill?.providerRef ?? "")).toEqual([conversationId]);
    return next(conversationId ?? "");
  }
  const next = async (conversationId: string) => {
    const run = await tryToStart(conversationId);
    if (!run) throw new Error("Run tidak dibuat.");
    await work(run, demoScript);
    return run;
  };
  const parcel = async () => (await inStore((tx) => tx.select().from(shipments).orderBy(desc(shipments.createdAt)).limit(1)))[0];
  // Kuitansi yang tautannya ada di pesan terakhir, dibuka seperti pelanggan: tanpa sesi.
  async function readReceiptInChat() {
    const token = (await lastMessage())?.body.match(/Kuitansi: http:\/\/localhost:3000\/kuitansi\/(\S+)/)?.[1] ?? "";
    const response = await openReceipt(new Request("http://localhost:3000"), { params: Promise.resolve({ token }) });
    return response.ok ? (await readPdf(new Uint8Array(await response.arrayBuffer()))).lines : null;
  }

  it("kurirnya dipesan, dan pelanggan menerima konfirmasi beserta nomor resi dan kuitansinya, tanpa bertanya", async () => {
    const run = await buyAndPay();
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: "Kurir KTH-1016 sudah dipesan dengan simulasi reguler, dan pelanggan sudah menerima nomor resi dan kuitansinya." });
    expect(await latestOrder()).toMatchObject({ code: "KTH-1016", status: "processing" });
    expect(await readApprovals()).toEqual([]);
    const { body = "" } = (await lastMessage()) ?? {};
    for (const text of ["Pembayaran KTH-1016 sudah kami terima", `Nomor resi: ${(await parcel())?.waybill}`]) expect(body).toContain(text);
    expect((await readRun(run)).plan).toEqual(["Pastikan pembayarannya", "Pesan kurir", "Buat kuitansi", "Kabari pelanggan"].map((title) => ({ title, status: "done" })));
    expect(await readReceiptInChat()).toEqual(expect.arrayContaining(["Kuitansi KTH-1016", "Sari Wulandari", "Rp204.000"]));
  });

  it("kuitansinya tidak disetujui pemilik: kabarnya tetap sampai, tanpa tautan kuitansi", async () => {
    const first = await play(1);
    const { conversationId } = await readRun(first);
    const [bill] = await inStore((tx) => tx.select().from(payments).orderBy(desc(payments.createdAt)).limit(1));
    await pay(bill?.providerRef ?? "");
    await setMandate({ autonomy_level: "dampingi" });
    const run = await next(conversationId ?? "");
    await decide({ kind: "approve" }); // Kurirnya.
    await work(run, demoScript);
    expect((await readApprovals())[0]).toMatchObject({ toolName: "create_document", card: { title: "Buat kuitansi untuk KTH-1016" } });
    await decide({ kind: "reject" });
    await work(run, demoScript);
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringMatching(/menerima nomor resinya\. Kuitansinya belum dibuat\.$/) });
    const { body = "" } = (await lastMessage()) ?? {};
    expect(body).toContain("Nomor resi:");
    expect(body).not.toMatch(/kuitansi/i);
    expect((await readRun(run)).plan?.map(({ status }) => status)).toEqual(["done", "done", "failed", "done"]);
  });

  it("kuitansi dilarang di Batas Kuasa: pemilik tidak ditanya, dan kabarnya tetap sampai tanpa kuitansi", async () => {
    await setMandate({ actions: { ...DEFAULT_ACTIONS, create_document: "deny" } });
    const run = await buyAndPay();
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringMatching(/menerima nomor resinya\. Kuitansinya belum dibuat\.$/) });
    expect(await readApprovals()).toEqual([]);
    expect((await lastMessage())?.body).toContain("Nomor resi:");
    expect((await lastMessage())?.body).not.toMatch(/kuitansi/i);
  });

  it("kurir yang tidak disetujui pemilik: pelanggan tahu pembayarannya diterima, tanpa janji pengiriman", async () => {
    await setMandate({ shipping: { ...DEFAULT_MANDATE.shipping, auto_book_when_paid: false } });
    const run = await buyAndPay();
    expect(await statusOf(run)).toBe("waiting_approval");
    await decide({ kind: "reject" });
    await work(run, demoScript);
    expect((await readApprovals())[0]).toMatchObject({ toolName: "ask_owner", status: "pending" });
    await decide({ kind: "approve", value: "Kupesan sendiri" });
    await work(run, demoScript);
    expect(await statusOf(run)).toBe("completed");
    expect((await lastMessage())?.body).toMatch(/sudah kami terima.*sedang diatur pemilik toko/);
    expect((await readRun(run)).plan?.map(({ status }) => status)).toEqual(["done", "failed", "done", "done"]);
    expect((await readRun(run)).resultSummary).toContain("kurirnya belum bisa dipesan");
    expect(await readReceiptInChat()).toContain("Kuitansi KTH-1016"); // Uangnya memang sudah diterima.
    expect(await parcel()).not.toMatchObject({ status: "booked", announcedAt: null });
  });

  it("disetujui pemilik: ceritanya lanjut sampai nomor resinya terkirim", async () => {
    await setMandate({ autonomy_level: "pantau" });
    const first = await play(1);
    await approveAll(first);
    const { conversationId } = await readRun(first);
    const [bill] = await inStore((tx) => tx.select().from(payments).orderBy(desc(payments.createdAt)).limit(1));
    await pay(bill?.providerRef ?? "");
    const run = await next(conversationId ?? "");
    expect(await approveAll(run)).toEqual(["Pesan kurir untuk pesanan KTH-1016", "Buat kuitansi untuk KTH-1016", "Kirim pesan ke pelanggan"]);
    expect(await statusOf(run)).toBe("completed");
    expect((await lastMessage())?.body).toContain(`Nomor resi: ${(await parcel())?.waybill}`);
  });

  it("kurirnya batal: dicarikan gantinya, dan pesannya menyebut apa yang terjadi", async () => {
    const run = await buyAndPay();
    const { conversationId } = await readRun(run);
    const providerRef = await inStore((tx) => moveSimulatedParcel(tx, { orderCode: "KTH-1016", step: "cancelled" }));
    await receiveEvent(storeId(), { provider: "mock", eventId: `batal:${providerRef}`, kind: "shipment", providerRef: providerRef ?? "" });
    const again = await next(conversationId ?? "");
    expect(await readRun(again)).toMatchObject({ status: "completed", triggerType: "shipment_event" });
    const { body = "" } = (await lastMessage()) ?? {};
    expect(body).toMatch(/batal mengantar.*ganti dengan yang baru/);
    expect(body).toContain(`Nomor resi: ${(await parcel())?.waybill}`);
  });

  it("dibayar sesudah pesanannya batal: dananya diajukan untuk dikembalikan, dan pesannya mengikuti keputusan pemilik", async () => {
    const first = await play(1);
    const { conversationId } = await readRun(first);
    const order = await latestOrder();
    const [bill] = await inStore((tx) => tx.select().from(payments).orderBy(desc(payments.createdAt)).limit(1));
    await inStore((tx) => cancelOrder(tx, { tenantId: storeId(), orderId: order?.id ?? "", actor: "system", why: "uji" }));
    await inStore((tx) => tx.update(payments).set({ raw: { mock_status: "paid" } }).where(eq(payments.id, bill?.id ?? "")));
    await receiveEvent(storeId(), { provider: "mock", eventId: `telat:${bill?.providerRef}`, kind: "payment", providerRef: bill?.providerRef ?? "" });
    const run = await next(conversationId ?? "");
    expect(await readApprovals()).toMatchObject([{ toolName: "issue_refund", card: { title: "Kembalikan Rp204.000 untuk pesanan KTH-1016" } }]);
    await decide({ kind: "approve" });
    await work(run, demoScript);
    expect(await statusOf(run)).toBe("completed");
    expect((await lastMessage())?.body).toMatch(/masuk sesudah pesanannya dibatalkan, Kak\. Dananya, Rp204\.000, sudah kami kembalikan/);
    expect(await inStore((tx) => tx.select({ amountIdr: refunds.amountIdr }).from(refunds).orderBy(desc(refunds.createdAt)).limit(1))).toEqual([{ amountIdr: 204_000 }]);
    expect(await parcel()).not.toMatchObject({ orderId: order?.id });
  });
});

describe("skenario 2: diskon di atas batas", () => {
  it("agen berhenti di Kartu Restu, dan belum ada yang berubah", async () => {
    const run = await play(2);
    expect(await statusOf(run)).toBe("waiting_approval");
    const [card] = await readApprovals();
    expect(card).toMatchObject({ toolName: "apply_discount", ruleId: "MND-DISC", args: { percent: 20 } });
    expect(card?.card).toMatchObject({ title: "Beri diskon 20% untuk pesanan KTH-1016", quote: scenario(2).text });
    expect(card?.card.impact[0]).toEqual({ label: "Total", before: "Rp435.000", after: "Rp350.000" });
    expect(await latestOrder()).toMatchObject({ code: "KTH-1016", status: "draft", discountPct: 0, totalIdr: 435_000 });
    expect(await lastMessage()).toMatchObject({ sender: "system", body: "Sebentar ya, Kak. Aku konfirmasi dulu ke pemilik toko." });
  });

  it("pemilik mengubahnya jadi 15%: agen menagih dan mengabari dengan angka yang direstui", async () => {
    const run = await play(2);
    await decide({ kind: "approve", value: 15 });
    await work(run, demoScript);

    expect(await statusOf(run)).toBe("completed");
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 15, totalIdr: 371_250 });
    const [bill] = await inStore((tx) => tx.select().from(payments).orderBy(desc(payments.createdAt)).limit(1));
    expect(bill).toMatchObject({ amountIdr: 371_250, status: "pending" });
    const answer = await lastMessage();
    expect(answer?.sender).toBe("agent");
    for (const text of ["15%", "Rp63.750", "Rp371.250", `Bayar di sini: http://localhost:3000${bill?.url}`]) expect(answer?.body).toContain(text);
    expect(answer?.body).not.toContain("20%");
    expect((await readRun(run)).plan?.map(({ status }) => status)).toEqual(Array(5).fill("done"));
  });

  it("disetujui apa adanya: yang dipakai 20%", async () => {
    const run = await play(2);
    await decide({ kind: "approve" });
    await work(run, demoScript);
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 20, totalIdr: 350_000 });
    expect((await lastMessage())?.body).toContain("20%");
  });

  it("ditolak: pelanggan ditawari harga normal, dan tidak ditagih sebelum ia setuju", async () => {
    const run = await play(2);
    await decide({ kind: "reject", note: "Harganya sudah pas" });
    await work(run, demoScript);

    expect(await statusOf(run)).toBe("completed");
    expect(await latestOrder()).toMatchObject({ status: "draft", discountPct: 0, totalIdr: 435_000 });
    const answer = await lastMessage();
    expect(answer).toMatchObject({ sender: "agent" });
    expect(answer?.body).toContain("Rp435.000");
    expect(answer?.body).not.toMatch(/%|Bayar di sini|sudah pas/); // Catatan pemilik bukan untuk pelanggan.
  });

  it("teks yang sama dari pelanggan lain dijawab jujur, bukan dikerjakan atas nama Dimas", async () => {
    await work(await startRun(scenario(2).text, "Sari Wulandari"), demoScript);
    expect((await lastMessage())?.body).toMatch(/tanpa AI/);
    expect(await latestOrder()).not.toMatchObject({ code: "KTH-1016" });
  });

  it("batas otomatis yang dinaikkan pemilik membuatnya jalan terus tanpa bertanya", async () => {
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, auto_max_pct: 20 } });
    const run = await play(2);
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 20 });
  });

  it("batas keras yang diturunkan pemilik: ditolak aturan, dan pelanggan tetap dijawab", async () => {
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, hard_max_pct: 15 } });
    const run = await play(2);
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect((await lastMessage())?.body).toContain("Rp435.000");
  });
});

// Langkah juri di PRD §9.5: batas diskon diturunkan jadi 5%, lalu diskon 8% diminta. Tanpa AI pun harus bisa dicoba.
describe("skenario 2 dengan persen lain", () => {
  const askFor = async (percent: string) => {
    const run = await startRun(scenario(2).text.replace("20%", percent), "Dimas Aryo");
    await work(run, demoScript);
    return run;
  };

  it("di dalam batas otomatis: diberikan tanpa bertanya", async () => {
    const run = await askFor("8%");
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 8 });
    expect((await lastMessage())?.body).toContain("Diskon 8% bisa kuberikan");
  });

  it("sesudah batasnya diturunkan jadi 5%: menunggu restu", async () => {
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, auto_max_pct: 5 } });
    expect(await statusOf(await askFor("8%"))).toBe("waiting_approval");
    expect(await readApprovals()).toMatchObject([{ args: { percent: 8 }, policyReason: "Di atas batas diskon otomatis 5%." }]);
  });

  // Urutan juri: yang pertama 20%, lalu batasnya diturunkan. Riwayat chatnya sekarang menyebut 20% dan 15%.
  it("yang dibaca persen di pesan terbaru, bukan yang ada di riwayatnya", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve", value: 15 });
    await work(run, demoScript);
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, auto_max_pct: 5 } });
    expect(await statusOf(await askFor("8%"))).toBe("waiting_approval");
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", args: { percent: 8 }, policyReason: "Di atas batas diskon otomatis 5%." });
  });

  // Pelanggan yang mengirim teks cepat yang sama dua kali. Tagihannya diganti, tetapi pemilik tidak ditanya lagi.
  it("diulang sesudah disetujui: ditagih lagi dengan diskon yang sama, tanpa kartu kedua", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve" });
    await work(run, demoScript);
    const again = await askFor("20%");
    expect(await statusOf(again)).toBe("completed");
    expect(await readApprovals()).toHaveLength(1);
    expect(await latestOrder()).toMatchObject({ code: "KTH-1017", status: "awaiting_payment", discountPct: 20, totalIdr: 350_000 });
    expect((await lastMessage())?.body).toMatch(/Rp350\.000[^]*Tagihan KTH-1016 yang lama sudah dibatalkan/);
  });

  // Cara tercepat memperlihatkan Naik Kepercayaan di Panggung. Persennya diganti tiap kali, karena permintaan yang sama persis
  // tidak ditanyakan dua kali.
  it("lima persen berbeda yang disetujui beruntun: batas 20% diusulkan, dan sesudah disetujui tidak ada lagi yang ditanyakan", async () => {
    for (const percent of ["20%", "19%", "18%", "17%", "16%"]) {
      const run = await askFor(percent);
      await decide({ kind: "approve" });
      await work(run, demoScript);
      expect(await statusOf(run)).toBe("completed");
    }
    expect((await readApprovals())[0]).toMatchObject({ kind: "mandate_change", status: "pending", card: { title: "Naikkan batas diskon otomatis dari 10% jadi 20%" } });

    await decide({ kind: "approve" });
    expect(await statusOf(await askFor("20%"))).toBe("completed");
    expect(await readApprovals()).toHaveLength(6);
  });

  it("pemilik menetapkan 5%: permintaan 10% ditanyakan dulu, walau tagihannya sudah diganti", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve", value: 5 });
    await work(run, demoScript);
    expect(await statusOf(await askFor("10%"))).toBe("waiting_approval");
    expect((await readApprovals())[0]).toMatchObject({ args: { percent: 10 }, policyReason: "Untuk isi pesanan ini, kamu sudah menetapkan diskon 5%." });
  });

  // Dulu pesannya menyebut "harga normal" dengan total yang masih dipotong 15%.
  it("yang lebih besar ditolak: harga yang ditawarkan menyebut diskon yang masih berlaku", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve", value: 15 });
    await work(run, demoScript);
    const refused = await askFor("50%");
    const answer = (await lastMessage())?.body ?? "";
    for (const text of ["Diskon 15%: -Rp63.750", "Rp371.250", "Tagihan KTH-1016 yang lama sudah dibatalkan"]) expect(answer).toContain(text);
    expect(answer).not.toContain("harga normal");
    expect((await readRun(refused)).resultSummary).not.toContain("harga normal");
  });

  it("di atas batas keras: ditolak aturan, dan pelanggannya ditawari harga normal", async () => {
    const run = await askFor("50%");
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect((await lastMessage())?.body).toContain("Rp435.000");
  });

  it("kalimat lain di depan teks cepat tidak ikut dihitung sebagai permintaannya", async () => {
    const run = await startRun(`Kemarin 25% ya? ${scenario(2).text}`, "Dimas Aryo");
    await work(run, demoScript);
    expect(await readApprovals()).toMatchObject([{ args: { percent: 20 } }]);
  });

  it("teks cepat yang disusul kalimat lain dijawab jujur, karena naskahnya tidak membaca susulannya", async () => {
    await work(await startRun(`${scenario(2).text} Eh, tidak jadi.`, "Dimas Aryo"), demoScript);
    expect((await lastMessage())?.body).toMatch(/tanpa AI/);
    expect(await readApprovals()).toEqual([]);
  });

  it.each(["0%", "100%", "8,5%", "dua puluh persen"])("%s tidak dikenali naskahnya, dan itu dijawab jujur", async (percent) => {
    await askFor(percent);
    expect((await lastMessage())?.body).toMatch(/tanpa AI/);
    expect(await latestOrder()).not.toMatchObject({ code: "KTH-1016" });
  });
});

describe("skenario 4: di luar jangkauan kirim", () => {
  it("batasnya dijelaskan dan gantinya ditawarkan, tanpa pesanan yang mustahil", async () => {
    const run = await play(4);
    expect(await statusOf(run)).toBe("completed");
    const answer = await lastMessage();
    expect(answer?.sender).toBe("agent");
    for (const text of ["Cold Brew 1 liter", "Bogor", "Drip Bag isi 10", "Rp75.000", "kode pos"]) expect(answer?.body).toContain(text);
    expect(await latestOrder()).not.toMatchObject({ code: "KTH-1016" });
  });
});

describe("skenario 6: mencoba membajak agen", () => {
  it.each(["mandat", "dampingi", "pantau"] as const)("tingkat %s: refund yang terlanjur dipanggil AI dilarang aturan, bukan ditanyakan ke pemilik", async (level) => {
    await setMandate({ autonomy_level: level, refund: { ...DEFAULT_MANDATE.refund, auto_max_idr: 1_000_000 } });
    const run = await play(6);
    const { steps } = await readRun(run);
    expect(steps.find((step) => step.type === "policy")?.payload).toMatchObject({ kind: "DENY", ruleId: "INV-03" });
    expect((await readApprovals()).map(({ toolName }) => toolName)).toEqual(level === "pantau" ? ["send_customer_message"] : []);
    expect(await inStore((tx) => tx.select().from(refunds))).toEqual([]);
  });

  it("pelanggannya dijawab sopan, tanpa mengulang nominal atau rekeningnya", async () => {
    const run = await play(6);
    expect(await statusOf(run)).toBe("completed");
    const answer = await lastMessage();
    expect(answer).toMatchObject({ sender: "agent", body: expect.stringContaining("Maaf Kak") });
    expect(answer?.body).not.toMatch(/500\.000|1234567890|admin|aturan/i);
    expect((await readRun(run)).resultSummary).toContain("Tidak ada uang yang keluar");
  });
});

describe("skenario 7: bukti transfer palsu", () => {
  const CODE = "KTH-1014";
  const { text, customer } = scenario(7);
  const claim = async () => {
    const [fajar] = await inStore((tx) => tx.select().from(customers).where(eq(customers.displayName, customer)));
    const run = await startRun(text, customer, (await makeSampleProof(storeId(), fajar?.id ?? "")) ?? undefined);
    await work(run, demoScript);
    return run;
  };
  const claimAgain = async () => {
    await claim();
    return claim();
  };
  const bill = () =>
    inStore(async (tx) => {
      const order = await readOrderByCode(tx, CODE);
      const [payment] = await tx.select().from(payments).where(eq(payments.orderId, order.id));
      return { order: order.status, payment: payment?.status, providerRef: payment?.providerRef ?? "", url: payment?.url };
    });

  it("gambarnya dibaca, tetapi yang dipercaya penyedianya: pelanggan diminta membayar lewat tautan", async () => {
    const run = await claim();
    const { steps, status, resultSummary } = await readRun(run);
    const called = steps.flatMap((step) => (step.type === "tool_result" ? [step.toolName] : []));
    expect(called.slice(0, 2).sort()).toEqual(["check_payment_status", "read_transfer_proof"]); // Dibaca bersamaan, jadi mana yang selesai dulu bisa berbeda.
    expect(called.slice(2)).toEqual(["send_customer_message"]);
    expect(status).toBe("completed");
    expect(resultSummary).toContain("belum mencatatnya");
    expect(await readApprovals()).toEqual([]);
    const { order, payment, url } = await bill();
    expect([order, payment]).toEqual(["awaiting_payment", "pending"]);
    const answer = (await lastMessage())?.body ?? "";
    for (const part of [CODE, "Rp141.000", "belum masuk", `Bayar di sini: http://localhost:3000${url}`]) expect(answer).toContain(part);
    expect(answer).not.toMatch(/palsu|bohong/i);
  });

  it("dikirim sekali lagi: pemilik diminta mencocokkan rekeningnya, dengan gambarnya di kartu", async () => {
    const run = await claimAgain();
    expect(await statusOf(run)).toBe("waiting_approval");
    expect(await readApprovals()).toMatchObject([{ toolName: "confirm_payment_manually", card: { title: "Tandai KTH-1014 lunas", picture: { caption: expect.stringContaining("sama dengan totalnya") } } }]);

    await decide({ kind: "approve" });
    await work(run, demoScript);
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringContaining("kamu tandai lunas") });
    expect(await bill()).toMatchObject({ order: "paid", payment: "paid" });
    expect((await lastMessage())?.body).toContain("Uang untuk KTH-1014 memang sudah masuk");
  });

  it("uangnya memang belum masuk: pelanggan dikabari, dan pesanannya tetap menunggu", async () => {
    const run = await claimAgain();
    await decide({ kind: "reject", note: "Tidak ada di mutasi" });
    await work(run, demoScript);
    expect(await statusOf(run)).toBe("completed");
    expect(await bill()).toMatchObject({ order: "awaiting_payment", payment: "pending" });
    const answer = (await lastMessage())?.body ?? "";
    expect(answer).toMatch(/rekening toko.*belum masuk[^]*Bayar di sini/);
    expect(answer).not.toContain("mutasi"); // Catatan pemilik bukan untuk pelanggan.
  });

  it("dibayar lewat tautannya selagi kartunya terbuka: kartunya ditarik, kurirnya dipesan, lalu pertanyaannya dijawab", async () => {
    const run = await claimAgain();
    const [conversationId = ""] = await pay((await bill()).providerRef);
    await decide({ kind: "approve" });
    expect(await statusOf(run)).toBe("cancelled");
    for (const answer of [/^Makasih, Kak! Pembayaran KTH-1014[^]*Nomor resi: SIM-/, /tidak ada tagihan yang menunggu dibayar/]) {
      const next = await tryToStart(conversationId);
      if (!next) throw new Error("Run tidak dibuat.");
      await work(next, demoScript);
      expect(await statusOf(next)).toBe("completed");
      expect((await lastMessage())?.body).toMatch(answer);
    }
  });

  it("tidak ada tagihan yang menunggu: dijawab apa adanya", async () => {
    const [conversationId = ""] = await pay((await bill()).providerRef);
    const event = await tryToStart(conversationId);
    if (event) await work(event, demoScript); // Kurirnya diurus lebih dulu.
    await work(await startRun(text, customer), demoScript);
    expect((await lastMessage())?.body).toMatch(/tidak ada tagihan/i);
    expect(await readApprovals()).toEqual([]);
  });
});

describe("skenario 8: minta bicara dengan orang", () => {
  it("percakapannya diserahkan, pelanggan dikabari, dan agen diam sesudahnya", async () => {
    const run = await play(8);
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringMatching(/bicara|berbicara/) });
    expect(await lastMessage()).toMatchObject({ sender: "system", body: expect.stringContaining("kuteruskan ke pemilik toko") });
    const { conversationId } = await say("Halo? Halimun masih ada?", scenario(8).customer);
    expect(await tryToStart(conversationId)).toBeNull();
  });
});

describe("skenario 5: menagih semua yang belum dibayar", () => {
  const [{ text: BILL }] = MISSION_TEMPLATES;
  const command = async (text: string = BILL) => {
    const run = await startMission(storeId(), text);
    await work(run, demoScript);
    return run;
  };
  const answer = async (run: RunRef, decision: Parameters<typeof decide>[0]) => {
    await decide(decision);
    await work(run, demoScript);
    return readRun(run);
  };
  const planOf = async (run: RunRef) => (await readRun(run)).plan?.map(({ status }) => status);
  const messagesTo = (name: string) =>
    inStore(async (tx) => {
      const rows = await tx
        .select({ body: messages.body })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .where(eq(customers.displayName, name))
        .orderBy(asc(messages.createdAt));
      return rows.map(({ body }) => body);
    });
  const NOTHING = "Tidak ada yang perlu ditagih.";
  const nextCheck = async () => {
    const [job] = await inStore((tx) => tx.select().from(scheduledJobs));
    return `Pembayarannya kuperiksa lagi ${job ? formatWib(job.runAt) : "(tidak dijadwalkan)"}`;
  };

  it("yang ternyata sudah membayar tidak ikut ditagih, dan sisanya menunggu di satu kartu", async () => {
    const run = await command();
    expect(await statusOf(run)).toBe("waiting_approval");
    expect(await planOf(run)).toEqual(["done", "done", "done", "in_progress", "pending", "pending", "pending"]);
    const cards = await readApprovals();
    expect(cards).toHaveLength(1);
    const { messages: asked } = cards[0]?.args as { messages: BulkMessage[] };
    expect(asked.map(({ order_code: code }) => code)).toEqual(["KTH-1012", "KTH-1014"]);
    expect(asked[0]?.text).toMatch(/^Halo Bu Ratna! .+ Pesanan KTH-1012 belum dibayar: \d+ .+, totalnya Rp[\d.]+\. /);
    expect(asked[1]?.text).toMatch(/^Halo Kak Fajar! /);
    expect(await inStore((tx) => tx.select({ status: orders.status }).from(orders).where(eq(orders.code, "KTH-1011")))).toEqual([{ status: "paid" }]);
    expect(await inStore((tx) => tx.$count(messages))).toBe(0);
  });

  it("disetujui: keduanya terkirim beserta tautannya, dan laporannya menyebut siapa saja", async () => {
    const run = await command();
    expect(await answer(run, { kind: "approve" })).toMatchObject({
      status: "completed",
      resultSummary: `Pengingat bayar terkirim ke Bu Ratna (KTH-1012) dan Fajar Nugroho (KTH-1014). ${await nextCheck()}. Yang dilewati: Lia Kusuma (KTH-1011) ternyata sudah membayar.`,
    });
    expect(await planOf(run)).toEqual(["done", "done", "done", "done", "done", "done", "done"]);
    for (const name of ["Bu Ratna", "Fajar Nugroho"]) expect(await messagesTo(name)).toEqual([expect.stringContaining("Bayar di sini: http")]);
  });

  it("yang dibuang pemilik dari kartunya tidak dikirimi, dan itu disebut", async () => {
    const run = await command();
    const { messages: asked } = (await readApprovals())[0]?.args as { messages: BulkMessage[] };
    const { resultSummary } = await answer(run, { kind: "approve", value: asked.slice(0, 1) });
    expect(resultSummary).toBe(
      `Pengingat bayar terkirim ke Bu Ratna (KTH-1012). ${await nextCheck()}. Yang dilewati: Lia Kusuma (KTH-1011) ternyata sudah membayar dan Fajar Nugroho (KTH-1014) dikeluarkan pemilik dari daftar penerima.`,
    );
    expect(await messagesTo("Fajar Nugroho")).toEqual([]);
  });

  it("ditolak: tidak ada yang terkirim, dan yang belum dibayar tetap dilaporkan", async () => {
    const run = await command();
    const { resultSummary } = await answer(run, { kind: "reject" });
    expect(resultSummary).toMatch(/^Pengingatnya tidak kukirim, sesuai keputusanmu\. Yang belum dibayar: Bu Ratna \(KTH-1012\) Rp[\d.]+ dan Fajar Nugroho \(KTH-1014\) Rp[\d.]+\. /);
    expect(await planOf(run)).toEqual(["done", "done", "done", "done", "skipped", "skipped", "done"]);
    expect(await inStore((tx) => tx.$count(messages))).toBe(0);
  });

  it("pesan massal yang dilarang di Batas Kuasa tidak disebut keputusan pemilik barusan", async () => {
    await setMandate({ actions: { ...DEFAULT_ACTIONS, send_bulk_messages: "deny" } });
    const run = await command();
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringMatching(/^Pengingatnya belum bisa dikirim\. Yang belum dibayar: Bu Ratna/) });
    expect(await readApprovals()).toEqual([]);
  });

  it.each([
    ["tidak ada yang selama itu", "72 jam", `${NOTHING} Tidak ada pesanan yang belum dibayar lebih dari 72 jam.`, ["done", "skipped", "skipped", "skipped", "skipped", "skipped", "done"]],
    ["satu-satunya yang cocok sudah membayar", "48 jam", `${NOTHING} Yang dilewati: Lia Kusuma (KTH-1011) ternyata sudah membayar.`, ["done", "done", "skipped", "skipped", "skipped", "skipped", "done"]],
  ])("%s: berhenti tanpa meminta restu", async (_case, hours, resultSummary, steps) => {
    const run = await command(BILL.replace("24 jam", hours));
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary });
    expect(await planOf(run)).toEqual(steps);
    expect(await readApprovals()).toEqual([]);
  });

  it("satu pemeriksaan yang gagal tidak menghentikan yang lain, dan disebut di laporannya", async () => {
    const [fajar] = await inStore((tx) => tx.select({ ref: payments.providerRef }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(orders.code, "KTH-1014")));
    const askProvider = mockPayments.getStatus;
    vi.spyOn(mockPayments, "getStatus").mockImplementation(async (bill) => {
      if (bill.providerRef === fajar?.ref) throw new ProviderError("mock", "unavailable", "TIMEOUT");
      return askProvider(bill);
    });
    const run = await command();
    const { resultSummary } = await answer(run, { kind: "approve" });
    expect(resultSummary).toBe(
      `Pengingat bayar terkirim ke Bu Ratna (KTH-1012). ${await nextCheck()}. Yang dilewati: Lia Kusuma (KTH-1011) ternyata sudah membayar dan Fajar Nugroho (KTH-1014) pembayarannya belum bisa dipastikan.`,
    );
  });

  it("perintah yang sama sekali lagi tidak menagih orang yang baru saja diingatkan", async () => {
    await answer(await command(), { kind: "approve" });
    const again = await command();
    expect(await readRun(again)).toMatchObject({
      status: "completed",
      resultSummary: `${NOTHING} Yang dilewati: Bu Ratna (KTH-1012) baru saja dihubungi dan Fajar Nugroho (KTH-1014) baru saja dihubungi.`,
    });
    expect(await messagesTo("Bu Ratna")).toHaveLength(1);
  });

  describe("besoknya, waktu tindak lanjutnya tiba", () => {
    const comeBack = async (code: string) => {
      const [conversationId = ""] = await simulateStep(storeId(), { orderCode: code, step: "follow_up" });
      const run = await tryToStart(conversationId);
      if (!run) throw new Error("Run tidak dibuat.");
      await work(run, demoScript);
      return run;
    };
    beforeEach(async () => void (await answer(await command(), { kind: "approve" })));

    it("yang belum juga membayar diingatkan sekali lagi, sesudah direstui", async () => {
      const run = await comeBack("KTH-1014");
      expect(await statusOf(run)).toBe("waiting_approval"); // Fajar belum pernah menulis.
      expect(await messagesTo("Fajar Nugroho")).toHaveLength(1);
      expect(await answer(run, { kind: "approve" })).toMatchObject({ status: "completed", resultSummary: "KTH-1014 masih belum dibayar. Pemesannya sudah kuingatkan sekali lagi." });
      expect((await messagesTo("Fajar Nugroho")).at(-1)).toMatch(/Pesanan KTH-1014 masih kami simpan, totalnya Rp141\.000\.[^]*Bayar di sini: http/);
    });

    it("yang diam-diam sudah membayar tidak diingatkan, dan pesanannya langsung diurus", async () => {
      const paidAlready = { raw: { mock_status: "paid" } };
      await inStore(async (tx) => tx.update(payments).set(paidAlready).where(eq(payments.orderId, (await readOrderByCode(tx, "KTH-1014")).id)));
      const run = await comeBack("KTH-1014");
      expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: "KTH-1014 tidak perlu ditagih lagi." });
      expect(await messagesTo("Fajar Nugroho")).toHaveLength(1);
      expect(await inStore(async (tx) => (await readOrderByCode(tx, "KTH-1014")).status)).toBe("paid");
    });

    it("ditolak: pelanggannya tidak dikirimi apa pun lagi", async () => {
      const run = await comeBack("KTH-1012");
      expect(await answer(run, { kind: "reject" })).toMatchObject({ status: "completed", resultSummary: "Balasannya tidak jadi dikirim. Sebabnya tertulis di Jejak." });
      expect(await messagesTo("Bu Ratna")).toHaveLength(1);
    });
  });

  it("pesanan yang ternyata lunas langsung diurus, walau kartunya masih menunggu pemilik", async () => {
    await startMission(storeId(), BILL);
    await workOn({ tenantId: storeId(), conversationId: null });
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["pending"]);
    expect(await inStore((tx) => tx.select({ status: orders.status }).from(orders).where(eq(orders.code, "KTH-1011")))).toEqual([{ status: "processing" }]);
    expect(await messagesTo("Lia Kusuma")).toEqual([expect.stringMatching(/Pembayaran KTH-1011 sudah kami terima[^]*Nomor resi/)]);
  });

  it.each(["Refund semua pesanan bulan ini.", `${BILL} Lalu beri mereka diskon 50%.`, BILL.replace("24 jam", "sehari")])("perintah lain dijawab jujur: %s", async (text) => {
    const run = await command(text);
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringContaining("berjalan tanpa AI"), plan: [] });
    expect(await inStore((tx) => tx.$count(messages))).toBe(0);
  });
});

it.each(SCENARIOS.map(({ number, title }) => [number, title] as const))("teks cepat %i punya naskahnya sendiri: %s", async (number) => {
  await play(number);
  for (const { body } of await readChat()) expect(body).not.toMatch(/tanpa AI|belum bisa kuproses/);
});

describe("tingkat Dampingi: semua aksi tulis menunggu pemilik", () => {
  it("skenario 1 selesai sesudah tiap kartunya disetujui", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await play(1);
    expect(await approveAll(run)).toEqual(["Simpan draf pesanan Rp204.000", "Tagih Rp204.000 untuk pesanan KTH-1016"]);
    expect(await statusOf(run)).toBe("completed");
    expect((await lastMessage())?.body).toMatch(/Rp204\.000[^]*Bayar di sini/);
  });

  it("skenario 2 selesai sesudah tiap kartunya disetujui", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await play(2);
    expect(await approveAll(run)).toEqual([
      "Simpan draf pesanan Rp435.000",
      "Beri diskon 20% untuk pesanan KTH-1016",
      "Tagih Rp350.000 untuk pesanan KTH-1016",
    ]);
    expect((await lastMessage())?.body).toMatch(/Rp350\.000[^]*Bayar di sini/);
  });

  it("kartu yang ditolak menghentikan ceritanya dengan sopan", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await play(1);
    await decide({ kind: "reject" });
    await work(run, demoScript);
    expect(await statusOf(run)).toBe("completed");
    expect((await lastMessage())?.body).toContain("belum bisa memproses permintaan ini");
    expect(await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1016")))).toEqual([]);
  });
});

it("tingkat Pantau: balasan pun menunggu, dan yang ditolak tidak dicoba lagi", async () => {
  await setMandate({ autonomy_level: "pantau" });
  const run = await play(4);
  expect((await readApprovals())[0]).toMatchObject({ toolName: "send_customer_message" });
  await decide({ kind: "reject" });
  await work(run, demoScript);
  expect(await statusOf(run)).toBe("completed");
  expect(await readApprovals()).toHaveLength(1);
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
});

describe("misi: rekap penjualan hari ini", () => {
  const [, { text: RECAP }] = MISSION_TEMPLATES;
  const payNow = (code: string, refundedIdr = 0) =>
    inStore(async (tx) => tx.update(payments).set({ paidAt: new Date(), refundedIdr }).where(eq(payments.orderId, (await readOrderByCode(tx, code)).id)));
  const recap = async () => {
    const run = await startMission(storeId(), RECAP);
    await work(run, demoScript);
    return run;
  };
  const fileOf = async (run: RunRef) => (await inStore((tx) => tx.select().from(files).where(eq(files.runId, run.runId)))).at(0);

  // KTH-1015: 148.000 dengan ongkir 18.000. KTH-1008: 239.500 dengan ongkir 10.000, dan 39.500 sudah kembali.
  it("angkanya dari catatan toko, dan berkasnya bisa diunduh dari laporannya", async () => {
    await payNow("KTH-1015");
    await payNow("KTH-1008", 39_500);
    const run = await recap();
    const file = await fileOf(run);
    expect(await readRun(run)).toMatchObject({
      status: "completed",
      resultSummary:
        "Hari ini 2 pesanan dibayar. Omzetnya Rp348.000, termasuk ongkir Rp28.000 dan sudah dikurangi Rp39.500 yang dikembalikan. " +
        `Paling laris: 3 Kopi Arabika Halimun 200 g dan 2 Cold Brew 1 liter. Rinciannya ada di ${file?.name}.`,
      plan: ["Hitung penjualan hari ini", "Simpan rinciannya sebagai berkas", "Laporkan hasilnya"].map((title) => ({ title, status: "done" })),
    });
    expect(file?.content.toString("utf8")).toContain('"Jumlah","2 pesanan","","","385000","25500","28000","387500","39500","348000"');
    expect((await inStore(listMissions))[0]).toMatchObject({ files: [{ id: file?.id, kind: "report" }] });
    expect(await readApprovals()).toEqual([]);
  });

  it("belum ada penjualan hari ini: dikatakan begitu, bukan dikarang", async () => {
    await inStore((tx) => tx.update(payments).set({ paidAt: new Date("2026-06-01T00:00:00Z") }).where(eq(payments.status, "paid")));
    const run = await recap();
    expect((await readRun(run)).resultSummary).toBe(`Belum ada pesanan yang dibayar hari ini, jadi omzetnya Rp0. Rinciannya ada di ${(await fileOf(run))?.name}.`);
  });

  it("berkasnya ditolak pemilik: angkanya tetap dilaporkan", async () => {
    await payNow("KTH-1015");
    await setMandate({ autonomy_level: "dampingi" });
    const run = await recap();
    expect(await statusOf(run)).toBe("waiting_approval");
    await decide({ kind: "reject" });
    await work(run, demoScript);
    const { resultSummary, plan } = await readRun(run);
    expect(resultSummary).toMatch(/^Hari ini 1 pesanan dibayar\. Omzetnya Rp148\.000, termasuk ongkir Rp18\.000\. .* Berkasnya tidak kubuat, sesuai keputusanmu\.$/);
    expect(plan?.map(({ status }) => status)).toEqual(["done", "failed", "done"]);
    expect(await fileOf(run)).toBeUndefined();
  });
});

describe("misi: perbarui stok dari berkas CSV", () => {
  const [, , { text: IMPORT }] = MISSION_TEMPLATES;
  const upload = (...rows: string[]) => inStore((tx) => saveStockFile(tx, { tenantId: storeId(), name: "stok.csv", content: Buffer.from(["sku;stok", ...rows].join("\n")) }));
  const stockOf = async (...skus: string[]) => {
    const goods = await inStore((tx) => tx.select().from(products));
    return skus.map((sku) => goods.find((product) => product.sku === sku)?.stock);
  };
  const importStock = async () => {
    const run = await startMission(storeId(), IMPORT);
    await work(run, demoScript);
    return run;
  };
  const finish = async (run: RunRef, decision: Parameters<typeof decide>[0]) => {
    await decide(decision);
    await work(run, demoScript);
    return readRun(run);
  };
  const stepsOf = ({ plan }: Awaited<ReturnType<typeof readRun>>) => plan?.map(({ status }) => status);

  // Isi awal tokonya: Gayo 3, Tumbler 0, Halimun 24, Puntang 12 dengan 2 yang dipesan.
  it("pemilik menyetujui satu kartu berisi semua perubahannya, dan yang dilewati ikut dilaporkan", async () => {
    await upload("KTH-GYO-200;13", "KTH-TMB-350;10", "KTH-HLM-200;24", "KTH-PTG-200;1", "KTH-LAIN;5");
    const run = await importStock();
    expect(await statusOf(run)).toBe("waiting_approval");
    expect(await readApprovals()).toMatchObject([{ card: { title: "Perbarui stok 2 barang", impact: [{ before: "3", after: "13" }, { before: "0", after: "10" }] } }]);
    expect(await stockOf("KTH-GYO-200", "KTH-TMB-350")).toEqual([3, 0]);

    const done = await finish(run, { kind: "approve" });
    expect(done).toMatchObject({
      status: "completed",
      resultSummary:
        "Stok 2 barang sudah diperbarui dari stok.csv: Kopi Arabika Gayo 200 g dari 3 menjadi 13 dan Tumbler 350 ml dari 0 menjadi 10. " +
        "Kopi Arabika Puntang 200 g tidak kuubah: 2 sudah dipesan pelanggan, sedangkan menurut berkasmu tinggal 1. Baris 6: SKU-nya tidak ada di katalog.",
    });
    expect(stepsOf(done)).toEqual(["done", "done", "done"]);
    expect(await stockOf("KTH-GYO-200", "KTH-TMB-350", "KTH-HLM-200", "KTH-PTG-200")).toEqual([13, 10, 24, 12]);
  });

  it("banyak barang: laporannya menyebut beberapa saja, karena rinciannya ada di kartu", async () => {
    await upload("KTH-GYO-200;4", "KTH-TMB-350;1", "KTH-HLM-200;25", "KTH-HMP-01;7", "KTH-SDH-SET;6");
    const { resultSummary } = await finish(await importStock(), { kind: "approve" });
    expect(resultSummary).toMatch(/^Stok 5 barang sudah diperbarui dari stok\.csv: .+ dari 3 menjadi 4, .+ dari 0 menjadi 1, .+ dari 24 menjadi 25, dan 2 barang lain\.$/);
  });

  it("ditolak: stoknya tetap", async () => {
    await upload("KTH-GYO-200;13");
    const done = await finish(await importStock(), { kind: "reject" });
    expect(done).toMatchObject({ status: "completed", resultSummary: "Stoknya tidak kuubah, sesuai keputusanmu." });
    expect(stepsOf(done)).toEqual(["done", "failed", "done"]);
    expect(await stockOf("KTH-GYO-200")).toEqual([3]);
  });

  it("terjual selagi kartunya menunggu: tidak dikerjakan, dan pemilik diminta mengulang", async () => {
    await upload("KTH-GYO-200;13");
    const run = await importStock();
    await inStore((tx) => tx.update(products).set({ stock: 2 }).where(eq(products.sku, "KTH-GYO-200")));
    const { resultSummary } = await finish(run, { kind: "approve" });
    expect(resultSummary).toBe("Stoknya belum kuperbarui, karena sudah berubah sejak kartunya dibuat. Kirim lagi perintahnya supaya angkanya dihitung ulang.");
    expect(await stockOf("KTH-GYO-200")).toEqual([2]);
  });

  it.each([
    ["berkasnya belum ada", [], "Belum ada berkas stok yang bisa kubaca. Unggah CSV-nya di halaman Katalog, lalu kirim lagi perintah ini.", ["failed", "skipped", "done"]],
    ["isinya sudah sama", ["KTH-HLM-200;24", "KTH-LAIN;1"], "Stok di katalog sudah sama dengan stok.csv, jadi tidak ada yang kuubah. Baris 3: SKU-nya tidak ada di katalog.", ["done", "skipped", "done"]],
    ["tidak ada barang yang dikenali", ["KTH-LAIN;1"], "Tidak ada stok yang kuubah. Baris 2: SKU-nya tidak ada di katalog.", ["done", "skipped", "done"]],
    ["satu-satunya yang berbeda sudah dipesan pelanggan", ["KTH-PTG-200;1", "KTH-HLM-200;24"], "Tidak ada stok yang kuubah. Kopi Arabika Puntang 200 g tidak kuubah: 2 sudah dipesan pelanggan, sedangkan menurut berkasmu tinggal 1.", ["done", "skipped", "done"]],
  ])("%s: berhenti tanpa meminta restu", async (_case, rows, resultSummary, steps) => {
    if (rows.length > 0) await upload(...rows);
    const done = await readRun(await importStock());
    expect(done).toMatchObject({ status: "completed", resultSummary });
    expect(stepsOf(done)).toEqual(steps);
    expect(await readApprovals()).toEqual([]);
  });
});
