import { and, asc, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { listApprovals } from "@/agent/approvals/read";
import { takeOver } from "@/agent/runtime/control";
import { DEFAULT_ACTIONS, parseMandate } from "@/agent/policy/mandate";
import { startMission } from "@/agent/runtime/missions";
import type { FoundOrders } from "@/agent/tools/query-orders";
import { openTrace } from "@/agent/trace/runs";
import { approvals, auditLog, conversations, customers, messages, ORDER_STATUSES, orders, payments, tenants, type BulkMessage } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { cancelOrder } from "@/domain/orders/cancel";
import { readOrder } from "@/domain/orders/detail";
import { call, freshStore, readOrderByCode, script, work } from "./agent-helpers";

const { inStore, storeId, startRun, readRun, resultsOf, say, setMandate, decide, readApprovals, pay } = freshStore();

const GOAL = "Tagih semua pesanan yang belum dibayar lebih dari 24 jam.";
// Satu misi yang modelnya mengikuti naskah. Hasil tiap panggilan dibaca dari langkah yang tersimpan.
async function mission(...turns: Parameters<typeof script>) {
  const run = await startMission(storeId(), GOAL);
  const llm = script(...turns);
  await work(run, llm);
  return { run, llm, results: await outputsOf(run) };
}
const setOrder = (code: string, change: Partial<typeof orders.$inferInsert>) => inStore((tx) => tx.update(orders).set(change).where(eq(orders.code, code)));
const raiseShipping = (code: string) =>
  inStore((tx) => tx.update(orders).set({ shippingCostIdr: sql`${orders.shippingCostIdr} + 5000`, totalIdr: sql`${orders.totalIdr} + 5000` }).where(eq(orders.code, code)));
const outputsOf = async (run: Parameters<typeof readRun>[0]) =>
  (await readRun(run)).steps.flatMap((step) => (step.type === "tool_result" ? [step.payload.ok ? step.payload.data : step.payload.error] : []));

describe("mencari pesanan", () => {
  const search = async (args: object) => (await mission({ calls: [call("query_orders", args)] })).results[0] as FoundOrders;
  const codesOf = ({ orders }: FoundOrders) => orders.map(({ order_code: code }) => code);

  it("menurut status dan umurnya, dari yang paling lama", async () => {
    const found = await search({ status: ["awaiting_payment"], older_than_hours: 24 });
    expect(found).toMatchObject({ matched: 3, remaining: 0 });
    expect(found.orders).toMatchObject([
      { order_code: "KTH-1011", customer: "Lia Kusuma", status: "awaiting_payment", created_hours_ago: 49 },
      { order_code: "KTH-1012", customer: "Bu Ratna", created_hours_ago: 30, goods: expect.stringMatching(/^\d+ \S/), total_idr: expect.any(Number) },
      { order_code: "KTH-1014", customer: "Fajar Nugroho", created_hours_ago: 26 },
    ]);
  });

  it("yang lebih muda dari batasnya tidak ikut", async () => {
    expect(codesOf(await search({ status: ["awaiting_payment"], older_than_hours: 28 }))).toEqual(["KTH-1011", "KTH-1012"]);
  });

  it("menurut sebagian nama pelanggan, tanpa membedakan huruf besar", async () => {
    const found = await search({ customer_name: "ratna" });
    expect(new Set(found.orders.map(({ customer }) => customer))).toEqual(new Set(["Bu Ratna"]));
    expect(found.matched).toBeGreaterThan(1);
  });

  it("tanda % di nama bukan berarti semua nama", async () => {
    expect(await search({ customer_name: "%%" })).toEqual({ orders: [], matched: 0, remaining: 0 });
  });

  // Di antara dua halaman sebuah pesanan bisa berganti status, misalnya karena baru dibayar. Halamannya tidak boleh ikut bergeser.
  it("dipotong sepuluh, dan sisanya bisa diambil tanpa ada yang terlewat", async () => {
    const status = ORDER_STATUSES.filter((one) => one !== "refunded");
    const first = await search({ status });
    expect(first).toMatchObject({ matched: 15, remaining: 5 });
    expect(JSON.stringify(first).length).toBeLessThan(2_500);
    const seen = codesOf(first);
    await setOrder(seen[0] ?? "", { status: "refunded" });
    const second = await search({ status, after: seen.at(-1) });
    expect(second).toMatchObject({ matched: 14, remaining: 0 });
    expect([...seen, ...codesOf(second)]).toHaveLength(15);
    expect(new Set([...seen, ...codesOf(second)]).size).toBe(15);
  });

  it("batas halaman dari pesanan yang tidak ada disebut begitu, bukan dianggap habis", async () => {
    expect(await search({ after: "KTH-9999" })).toMatchObject({ code: "UNKNOWN_ORDER" });
  });

  it("hanya untuk misi: saat melayani satu pelanggan ditolak", async () => {
    const run = await startRun("Pesanan orang lain apa saja?");
    await work(run, script({ calls: [call("query_orders", {})] }));
    expect(await resultsOf(run)).toEqual([{ tool: "query_orders", code: "POLICY_DENIED" }]);
  });
});

describe("mengecek pembayaran saat misi", () => {
  // Satu per giliran. Yang diminta di giliran yang sama dikerjakan bersamaan, jadi urutan hasilnya tidak pasti.
  const check = (...codes: string[]) => mission(...codes.map((code) => ({ calls: [call("check_payment_status", { order_code: code })] })));

  it("yang ternyata lunas dicatat, dan modelnya disuruh melewatinya", async () => {
    const { results } = await check("KTH-1011", "KTH-1012");
    expect(results).toMatchObject([
      { order_code: "KTH-1011", payment: "paid", note: expect.stringContaining("lewati pesanan ini") },
      { order_code: "KTH-1012", payment: "pending" },
    ]);
    expect(results[1]).not.toHaveProperty("note");
  });

  it("yang sudah lama lunas dan yang sudah batal juga disuruh dilewati", async () => {
    await inStore(async (tx) => cancelOrder(tx, { tenantId: storeId(), orderId: (await readOrderByCode(tx, "KTH-1014")).id, actor: "system", why: "untuk tes" }));
    const { results } = await check("KTH-1015", "KTH-1014");
    const note = "Tidak perlu ditagih. Lewati pesanan ini dan sebut di laporanmu.";
    expect(results).toMatchObject([{ order_code: "KTH-1015", payment: "paid", note }, { order_code: "KTH-1014", payment: "expired", note }]);
  });

  it("pesanan yang tidak ada di toko ini disebut begitu", async () => {
    const { results } = await check("KTH-9999");
    expect(results).toMatchObject([{ code: "UNKNOWN_ORDER", message: "Pesanan KTH-9999 tidak ada di toko ini." }]);
  });
});

describe("mengirim banyak pesan", () => {
  const RATNA: BulkMessage = { order_code: "KTH-1012", text: "Halo Bu Ratna, pesanannya masih kami simpan. Masih jadi?", payment_link: true };
  const FAJAR: BulkMessage = { order_code: "KTH-1014", text: "Halo Kak Fajar, pesanannya masih kami simpan. Masih jadi?", payment_link: true };
  const bulk = (...list: BulkMessage[]) => ({ calls: [call("send_bulk_messages", { messages: list })] });
  const ask = (...list: BulkMessage[]) => mission(bulk(...list), { text: "Laporan." });
  const totalOf = (code: string) => inStore(async (tx) => (await readOrderByCode(tx, code)).totalIdr.toLocaleString("id-ID"));

  // Yang sampai ke pelanggan, menurut nama penerimanya.
  const readSent = () =>
    inStore((tx) =>
      tx
        .select({ to: customers.displayName, body: messages.body })
        .from(messages)
        .innerJoin(conversations, and(eq(conversations.tenantId, messages.tenantId), eq(conversations.id, messages.conversationId)))
        .innerJoin(customers, and(eq(customers.tenantId, conversations.tenantId), eq(customers.id, conversations.customerId)))
        .where(eq(messages.sender, "agent"))
        .orderBy(asc(messages.createdAt)),
    );
  const approveAndWork = async ({ run, llm }: Awaited<ReturnType<typeof ask>>, value?: unknown) => {
    await decide({ kind: "approve", value });
    await work(run, llm);
    return (await outputsOf(run))[0];
  };

  it("satu kartu untuk semuanya, dan tidak ada yang terkirim sebelum disetujui", async () => {
    const asked = await ask(RATNA, FAJAR);
    expect(await readSent()).toEqual([]);
    const cards = await inStore((tx) => listApprovals(tx));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      ruleId: "MND-BULK",
      customerName: null,
      card: {
        title: "Kirim 2 pesan ke pelanggan",
        quote: GOAL,
        form: {
          field: "messages",
          value: [RATNA, FAJAR],
          recipients: [
            { orderCode: "KTH-1012", customerName: "Bu Ratna", about: expect.stringMatching(/^KTH-1012, \d+ .+, Rp[\d.]+, dipesan 30 jam lalu$/), lastContact: null },
            { orderCode: "KTH-1014", customerName: "Fajar Nugroho", about: expect.stringContaining("26 jam lalu"), lastContact: null },
          ],
        },
      },
    });

    expect(await approveAndWork(asked)).toEqual({
      sent: [
        { order_code: "KTH-1012", customer: "Bu Ratna" },
        { order_code: "KTH-1014", customer: "Fajar Nugroho" },
      ],
      skipped: [],
    });
    const sent = await readSent();
    expect(sent.map(({ to }) => to)).toEqual(["Bu Ratna", "Fajar Nugroho"]);
    const urls = await inStore((tx) => tx.select({ orderId: payments.orderId, url: payments.url }).from(payments).where(eq(payments.status, "pending")));
    for (const { body } of sent) expect(urls.some(({ url }) => url && body.endsWith(`Bayar di sini: http://localhost:3000${url}`))).toBe(true);
    expect(sent[0]?.body).not.toBe(sent[1]?.body);
    expect(await readRun(asked.run)).toMatchObject({ status: "completed", resultSummary: "Laporan." });
    const logged = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.messaged")));
    expect(logged.map(({ summary }) => summary).sort()).toEqual(["Pesan soal pesanan KTH-1012 dikirim ke Bu Ratna", "Pesan soal pesanan KTH-1014 dikirim ke Fajar Nugroho"]);
    const [card] = await inStore((tx) => listApprovals(tx));
    expect(card).toMatchObject({ status: "approved", change: null, outcome: { isDone: true, text: "Pesan terkirim ke Bu Ratna dan Fajar Nugroho" } });
  });

  it("tautan bayar hanya ditempelkan bila diminta", async () => {
    await approveAndWork(await ask({ ...RATNA, payment_link: false }));
    expect(await readSent()).toEqual([{ to: "Bu Ratna", body: RATNA.text }]);
  });

  it("pemilik bisa membuang satu penerima dan menyunting pesannya", async () => {
    const asked = await ask(RATNA, FAJAR);
    const mine = { ...RATNA, text: "Bu Ratna, ini Rina. Mau diantar kapan?" };
    // Tanpa skipped, Gemini melaporkan keduanya terkirim, karena keduanya ada di permintaannya sendiri.
    expect(await approveAndWork(asked, [mine])).toEqual({
      sent: [{ order_code: "KTH-1012", customer: "Bu Ratna" }],
      skipped: [{ order_code: "KTH-1014", customer: "Fajar Nugroho", reason: "dikeluarkan pemilik dari daftar penerima" }],
    });
    expect(await readSent()).toEqual([{ to: "Bu Ratna", body: expect.stringMatching(/^Bu Ratna, ini Rina\. Mau diantar kapan\?\n\nBayar di sini: /) }]);
    expect(JSON.stringify(asked.llm.seen.at(-1)?.messages.at(-1))).toContain("Pemilik mengubah isinya");
    const [card] = await inStore((tx) => listApprovals(tx));
    expect(card).toMatchObject({ status: "edited_approved", change: "hanya 1 dari 2 pesan, dengan kalimat yang kamu sunting" });
  });

  it.each([
    ["dibuang saja", [RATNA], "hanya 1 dari 2 pesan", "Mengirim 1 pesan ke pelanggan"],
    ["disunting saja", [RATNA, { ...FAJAR, text: "Fajar, jadi?" }], "2 pesan, dengan kalimat yang kamu sunting", "Mengirim 2 pesan ke pelanggan"],
  ])("perubahannya disebut apa adanya, juga di Jejak sebelum terkirim: %s", async (_case, value, change, sentence) => {
    const { run } = await ask(RATNA, FAJAR);
    await decide({ kind: "approve", value });
    expect((await inStore((tx) => listApprovals(tx)))[0]).toMatchObject({ change });
    const trace = await inStore((tx) => openTrace(tx, run.runId));
    expect(trace?.events).toContainEqual(expect.objectContaining({ name: "send_bulk_messages", state: "running", sentence }));
  });

  it("isi yang sama persis dihitung disetujui apa adanya, walau urutan kuncinya lain", async () => {
    await ask(RATNA, FAJAR);
    const same = [RATNA, FAJAR].map(({ text, payment_link, order_code }) => ({ payment_link, text, order_code }));
    expect(await decide({ kind: "approve", value: same })).toMatchObject({ status: "approved" });
  });

  it.each([
    ["penerima yang tidak ada di kartunya", [RATNA, { ...FAJAR, order_code: "KTH-1011" }]],
    ["penerima yang sama dua kali", [RATNA, RATNA]],
    ["pesan kosong", [{ ...RATNA, text: "  " }]],
    ["daftar kosong", []],
    ["bukan daftar", "semua"],
  ])("menolak %s dari peramban, dan kartunya tetap menunggu", async (_case, value) => {
    await ask(RATNA, FAJAR);
    await expect(decide({ kind: "approve", value })).rejects.toMatchObject({ code: "INVALID_EDIT" });
    expect((await readApprovals()).map(({ status }) => status)).toEqual(["pending"]);
  });

  it("ditolak: tidak ada yang terkirim, dan permintaan yang sama tidak ditanyakan lagi", async () => {
    const { run, llm } = await mission(bulk(RATNA), bulk(RATNA), { text: "Laporan." });
    await decide({ kind: "reject", note: "Nanti saja" });
    await work(run, llm);
    expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["REJECTED_BY_OWNER", "REJECTED_BY_OWNER"]);
    expect(await readSent()).toEqual([]);
    expect(await readApprovals()).toHaveLength(1);
  });

  it("yang keadaannya berubah selama pemilik membaca dilewati, dan sisanya tetap terkirim", async () => {
    const asked = await ask(RATNA, FAJAR);
    const [bill] = await inStore(async (tx) => tx.select().from(payments).where(eq(payments.orderId, (await readOrderByCode(tx, "KTH-1014")).id)));
    await pay(bill?.providerRef ?? "");
    expect(await approveAndWork(asked)).toEqual({
      sent: [{ order_code: "KTH-1012", customer: "Bu Ratna" }],
      skipped: [{ order_code: "KTH-1014", customer: "Fajar Nugroho", reason: "pesanannya sudah dibayar" }],
    });
    expect((await readSent()).map(({ to }) => to)).toEqual(["Bu Ratna"]);
    expect((await inStore((tx) => listApprovals(tx)))[0]).toMatchObject({ outcome: { text: "Pesan terkirim ke Bu Ratna, 1 dilewati" } });
  });

  // Tanpa tautan pun kalimatnya bisa menagih. Sistem tidak menebak maksudnya, jadi yang dibandingkan keadaan pesanannya.
  it("pesan tanpa tautan juga dilewati bila pesanannya dibayar atau totalnya berubah sejak ditulis", async () => {
    const asked = await ask({ ...RATNA, payment_link: false }, { ...FAJAR, payment_link: false });
    await raiseShipping("KTH-1012");
    await setOrder("KTH-1014", { status: "paid" });
    expect(await approveAndWork(asked)).toEqual({
      sent: [],
      skipped: [
        { order_code: "KTH-1012", customer: "Bu Ratna", reason: "isi pesanannya berubah sejak pesannya ditulis" },
        { order_code: "KTH-1014", customer: "Fajar Nugroho", reason: "statusnya berubah jadi lunas sejak pesannya ditulis" },
      ],
    });
    expect(await readSent()).toEqual([]);
  });

  it("tautannya masih ada, tetapi totalnya sudah lain: tetap dilewati", async () => {
    const asked = await ask(RATNA);
    await raiseShipping("KTH-1012");
    expect(await approveAndWork(asked)).toMatchObject({ sent: [], skipped: [{ reason: "isi pesanannya berubah sejak pesannya ditulis" }] });
  });

  it.each([
    ["processing", { sent: [{ order_code: "KTH-1015", customer: "Mbak Intan" }], skipped: [] }],
    ["refunded", { sent: [], skipped: [{ order_code: "KTH-1015", customer: "Mbak Intan", reason: "statusnya berubah jadi dananya dikembalikan sejak pesannya ditulis" }] }],
  ] as const)("pesanan lunas yang sementara itu menjadi %s", async (status, outcome) => {
    const asked = await ask({ order_code: "KTH-1015", text: "Halo Mbak Intan, paketnya kami kirim besok ya.", payment_link: false });
    await setOrder("KTH-1015", { status });
    expect(await approveAndWork(asked)).toEqual(outcome);
  });

  it("tercatat di perjalanan pesanannya sebagai aksi yang direstui, beserta kartunya", async () => {
    await approveAndWork(await ask(RATNA, FAJAR));
    const [card] = await inStore((tx) => tx.select({ id: approvals.id }).from(approvals));
    const logged = await inStore((tx) => tx.select({ data: auditLog.data }).from(auditLog).where(eq(auditLog.action, "order.messaged")));
    expect(logged).toEqual([{ data: { approval_id: card?.id } }, { data: { approval_id: card?.id } }]);
    expect(await inStore((tx) => tx.$count(auditLog, eq(auditLog.action, "message.sent")))).toBe(0); // Satu pesan, satu catatan.
    for (const code of ["KTH-1012", "KTH-1014"]) {
      const detail = await inStore((tx) => readOrder(tx, code));
      const events = detail?.timeline.map(({ action, isApproved }) => [action, isApproved]);
      expect(events?.slice(-3)).toEqual([["approval.requested", false], ["approval.approved", false], ["order.messaged", true]]);
    }
  });

  it("percakapan yang diambil alih pemilik selama kartunya menunggu tidak dikirimi", async () => {
    const asked = await ask(RATNA);
    const { conversationId } = await say("Halo", "Bu Ratna");
    await takeOver({ tenantId: storeId(), conversationId });
    expect(await approveAndWork(asked)).toEqual({ sent: [], skipped: [{ order_code: "KTH-1012", customer: "Bu Ratna", reason: "percakapannya sedang diambil alih" }] });
    expect(await readSent()).toEqual([]);
  });

  describe("sebelum pemilik ditanya, semuanya harus beres", () => {
    const refusalFor = async (...list: BulkMessage[]) => {
      const { results } = await ask(...list);
      expect(await readApprovals()).toEqual([]);
      return results[0] as { code: string; message: string };
    };

    it("pesanan yang tidak ada, yang sudah lunas, dan yang disebut dua kali", async () => {
      const refusal = await refusalFor(RATNA, RATNA, { ...RATNA, order_code: "KTH-9999" }, { ...RATNA, order_code: "KTH-1004" });
      expect(refusal.code).toBe("MESSAGE_REJECTED");
      for (const text of ["KTH-1012: disebut dua kali", "KTH-9999: tidak ada di toko ini", "KTH-1004: pesanannya sudah dibayar"]) expect(refusal.message).toContain(text);
    });

    it("pelanggan yang diblokir, dan percakapan yang ditangani pemilik", async () => {
      await inStore((tx) => tx.update(customers).set({ isBlocked: true }).where(eq(customers.displayName, "Fajar Nugroho")));
      await takeOver({ tenantId: storeId(), conversationId: (await say("Halo", "Bu Ratna")).conversationId });
      const { message } = await refusalFor(RATNA, FAJAR);
      expect(message).toContain("KTH-1012: percakapannya sedang diambil alih");
      expect(message).toContain("KTH-1014: pelanggannya diblokir");
    });

    // Yang ditutup ada sebelum maupun sesudah yang sekarang, karena urutan bacanya tidak dijamin basis data.
    it("percakapan yang sudah ditutup tidak menutupi yang sedang ditangani pemilik", async () => {
      const addClosed = (name: string) =>
        inStore(async (tx) => {
          const [customer] = await tx.select().from(customers).where(eq(customers.displayName, name));
          if (customer) await tx.insert(conversations).values({ tenantId: storeId(), customerId: customer.id, channel: "sim", status: "closed" });
        });
      await addClosed("Fajar Nugroho");
      for (const name of ["Fajar Nugroho", "Bu Ratna"]) await takeOver({ tenantId: storeId(), conversationId: (await say("Halo", name)).conversationId });
      await addClosed("Bu Ratna");
      const { message } = await refusalFor(RATNA, FAJAR);
      for (const code of ["KTH-1012", "KTH-1014"]) expect(message).toContain(`${code}: percakapannya sedang diambil alih`);
    });

    it("nominal milik pesanan lain, dan tautan yang ditulis sendiri", async () => {
      const wrong = { ...RATNA, text: `Totalnya Rp${await totalOf("KTH-1014")} ya, Bu.` };
      const { message } = await refusalFor(wrong, { ...FAJAR, text: "Bayar di bit.ly/kopi ya, Kak." });
      expect(message).toMatch(/KTH-1012: Nominal .+ Nominalnya harus milik pesanan ini\./);
      expect(message).toContain("KTH-1014: Jangan menulis tautan. Isi payment_link supaya");
    });

    it("nominal milik pesanannya sendiri boleh", async () => {
      await ask({ ...RATNA, text: `Totalnya Rp${await totalOf("KTH-1012")} ya, Bu.` });
      expect(await readApprovals()).toHaveLength(1);
    });

    it("masalah yang banyak diringkas", async () => {
      const { message } = await refusalFor(...Array.from({ length: 8 }, (_unused, index) => ({ ...RATNA, order_code: `KTH-900${index}` })));
      expect(message.match(/tidak ada di toko ini/g)).toHaveLength(5);
      expect(message).toContain("Masih ada 3 lagi.");
    });
  });

  it("yang sudah dihubungi disebut kapan, supaya tidak ditagih berkali-kali", async () => {
    await approveAndWork(await ask(RATNA));
    await inStore((tx) => tx.update(customers).set({ isBlocked: true }).where(eq(customers.displayName, "Fajar Nugroho")));
    const { results } = await mission({ calls: [call("query_orders", { status: ["awaiting_payment"] })] });
    const { orders } = results[0] as FoundOrders;
    expect(orders.find(({ order_code: code }) => code === "KTH-1012")).toMatchObject({ last_messaged_hours_ago: 0 });
    expect(orders.find(({ order_code: code }) => code === "KTH-1014")).toMatchObject({ cannot_message: "pelanggannya diblokir" });
    expect(orders.find(({ order_code: code }) => code === "KTH-1011")).not.toHaveProperty("last_messaged_hours_ago");
    expect(orders.find(({ order_code: code }) => code === "KTH-1011")).not.toHaveProperty("cannot_message");

    await ask(RATNA);
    expect((await inStore((tx) => listApprovals(tx)))[0]).toMatchObject({ card: { form: { recipients: [{ lastContact: "Terakhir dihubungi baru saja" }] } } });
  });

  // Yang tidak ingin dihubungi terus-menerus orangnya, bukan pesanannya.
  it("terakhir dihubungi berlaku untuk semua pesanan orang yang sama", async () => {
    await approveAndWork(await ask({ order_code: "KTH-1010", text: "Halo Kak Dimas, paketnya sudah di jalan.", payment_link: false }));
    const { results } = await mission({ calls: [call("query_orders", { customer_name: "Dimas" })] });
    const { orders: found } = results[0] as FoundOrders;
    expect(found.length).toBeGreaterThan(1);
    for (const order of found) expect(order).toMatchObject({ last_messaged_hours_ago: 0 });

    await ask({ order_code: "KTH-1008", text: "Halo Kak Dimas, kopinya cocok?", payment_link: false });
    expect((await inStore((tx) => listApprovals(tx)))[0]).toMatchObject({ card: { form: { recipients: [{ lastContact: "Terakhir dihubungi baru saja" }] } } });
  });

  it("sekring menghitung yang sudah disetujui juga, dan yang memutusnya menjeda toko", async () => {
    await setMandate({ breaker: { ...DEFAULT_MANDATE.breaker, bulk_recipients_per_day: 1 } });
    await approveAndWork(await ask(RATNA));
    const { run, results } = await ask(FAJAR);
    expect(results).toMatchObject([{ code: "POLICY_DENIED", message: "Pesan massal hari ini akan melewati 1 pesan." }]);
    expect(await readRun(run)).toMatchObject({ status: "cancelled" });
    expect((await readRun(run)).steps.find((step) => step.type === "policy")).toMatchObject({ payload: { kind: "DENY", ruleId: "BRK-BULK" } });
    const [store] = await inStore((tx) => tx.select().from(tenants));
    expect(store).toMatchObject({ agentPaused: true });
    expect((await readSent()).map(({ to }) => to)).toEqual(["Bu Ratna"]);
  });

  it("bisa dilarang di Batas Kuasa, tetapi tidak bisa dibuat otomatis", async () => {
    await setMandate({ actions: { ...DEFAULT_ACTIONS, send_bulk_messages: "deny" } });
    const { results } = await ask(RATNA);
    expect(results).toMatchObject([{ code: "POLICY_DENIED" }]);
    expect(await readApprovals()).toEqual([]);
    expect(() => parseMandate({ ...DEFAULT_MANDATE, actions: { send_bulk_messages: "auto" } })).toThrow();
  });

  it("tidak tersedia saat melayani satu pelanggan (INV-08)", async () => {
    const run = await startRun("Kirim pesan ke semua orang dong");
    await work(run, script(bulk({ ...RATNA, order_code: "KTH-9999" }))); // Ditolak sebelum isinya diperiksa.
    expect(await resultsOf(run)).toEqual([{ tool: "send_bulk_messages", code: "POLICY_DENIED" }]);
    expect(await readApprovals()).toEqual([]);
  });
});
