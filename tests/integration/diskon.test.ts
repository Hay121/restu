import { eq, gt } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLog, orders, products } from "@/db/schema";
import { setDiscount } from "@/domain/orders/discount";
import { call, freshStore, saveDraft, script, send, work } from "./agent-helpers";

const { inStore, startRun, readRun, resultsOf, readChat, readApprovals, setMandate, decide } = freshStore();

const CODE = "KTH-1016";
const reply = { calls: [send("Siap, Kak.")] };
const draft = (qty = 5, sku = "KTH-HLM-200") => call("upsert_draft_order", { items: [{ sku, qty }] });
const discount = (percent: number) => call("apply_discount", { order_code: CODE, percent });
const readOrder = () => inStore(async (tx) => (await tx.select().from(orders).where(eq(orders.code, CODE)))[0]);

// Dimas sudah lima kali memesan, dan pernah sekali mendapat diskon 10%.
async function askForDiscount(percent: number, ...after: Parameters<typeof script>) {
  const run = await startRun("Halimun 5 ya, diskon dong", "Dimas Aryo");
  const llm = script({ calls: [draft()] }, { calls: [discount(percent)] }, ...(after.length > 0 ? after : [reply]));
  await work(run, llm);
  return { run, llm, resume: () => work(run, llm) };
}

it("B-01: diskon di dalam batas otomatis langsung diberikan", async () => {
  const { run } = await askForDiscount(10);
  expect(await readOrder()).toMatchObject({ discountPct: 10, discountIdr: 42_500, totalIdr: 382_500 });
  expect(await readApprovals()).toEqual([]);
  expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ok", "ok", "ok"]);
  const audit = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.discounted")));
  expect(audit).toMatchObject([
    { actorType: "agent", summary: "Diskon 10% (Rp42.500) untuk KTH-1016", data: { discount_idr: 42_500, approval_id: null } },
  ]);
});

describe("B-02: diskon di atas batas otomatis", () => {
  it("menunggu pemilik, dan kartunya berisi semua yang ia perlukan untuk memutuskan", async () => {
    const { run } = await askForDiscount(20);
    expect((await readRun(run)).status).toBe("waiting_approval");
    expect(await readOrder()).toMatchObject({ discountPct: 0, totalIdr: 425_000 });
    const [approval] = await readApprovals();
    expect(approval).toMatchObject({ ruleId: "MND-DISC", policyReason: "Di atas batas diskon otomatis 10%." });
    expect(approval?.card).toEqual({
      title: "Beri diskon 20% untuk pesanan KTH-1016",
      button: "Setujui diskon",
      risk: "sedang",
      undo: "Bisa dibatalkan sebelum dibayar.",
      impact: [
        { label: "Total", before: "Rp425.000", after: "Rp340.000" },
        { label: "Margin perkiraan", before: "38%", after: "22,5%" },
      ],
      evidence: [
        "Dimas Aryo: 4 pesanan, total belanja Rp918.500",
        "Pernah diberi diskon 1 kali, paling tinggi 10%",
        "Sisa stok sesudah pesanan ini: 18 Kopi Arabika Halimun 200 g",
      ],
      quote: "Halimun 5 ya, diskon dong",
      form: { field: "percent", value: 20, max: 30, currentPct: 0, subtotalIdr: 425_000, shippingCostIdr: 0, costIdr: 263_500 },
    });
  });

  it("diubah pemilik menjadi 15%: yang berlaku 15%, dan model diberi tahu supaya tidak menyebut 20%", async () => {
    const { run, llm, resume } = await askForDiscount(20);
    expect(await decide({ kind: "approve", value: 15 })).toMatchObject({ status: "edited_approved" });
    await resume();

    expect(await readOrder()).toMatchObject({ discountPct: 15, discountIdr: 63_750, totalIdr: 361_250 });
    const [approval] = await readApprovals();
    expect(approval).toMatchObject({ status: "edited_approved", args: { percent: 20 }, finalArgs: { percent: 15 } });
    const [audit] = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "order.discounted")));
    expect(audit?.data).toEqual({ discount_idr: 63_750, approval_id: approval?.id });
    expect(JSON.stringify(llm.seen[2]?.messages.at(-1))).toMatch(/"discount_pct":15.*Pemilik mengubah isinya/);
    expect((await readRun(run)).status).toBe("completed");
  });

  // Yang dijanjikan ke pelanggan harus sama dengan yang diputuskan pemilik, walau modelnya salah menulis.
  it("model yang masih menyebut 20% ditolak pesannya, lalu menulis ulang dengan 15%", async () => {
    const promise = (percent: number) => send(`Diskon ${percent}% sudah masuk ya!`);
    const { run, resume } = await askForDiscount(20, { calls: [promise(20)] }, { calls: [promise(15)] });
    await decide({ kind: "approve", value: 15 });
    await resume();
    expect((await resultsOf(run)).slice(2)).toEqual([
      { tool: "send_customer_message", code: "MESSAGE_REJECTED" },
      { tool: "send_customer_message", code: "ok" },
    ]);
    expect((await readChat()).at(-1)?.body).toBe("Diskon 15% sudah masuk ya!");
  });

  it("diskon yang belum diberikan tidak bisa dijanjikan lebih dulu", async () => {
    const run = await startRun("Halimun 5, diskon 20% ya", "Dimas Aryo");
    await work(run, script({ calls: [draft()] }, { calls: [send("Diskon 20% sudah masuk ya!"), discount(20)] }, reply));
    expect((await resultsOf(run)).map(({ code }) => code)).toEqual(["ok", "MESSAGE_REJECTED", "SKIPPED", "ok"]);
  });

  it("disetujui tanpa mengubah angkanya tidak dicatat sebagai diubah", async () => {
    const { resume, llm } = await askForDiscount(20);
    expect(await decide({ kind: "approve", value: 20 })).toMatchObject({ status: "approved" });
    await resume();
    expect((await readOrder())?.discountPct).toBe(20);
    expect((await readApprovals())[0]?.finalArgs).toBeNull();
    expect(JSON.stringify(llm.seen.at(-1))).not.toContain("Pemilik mengubah isinya");
  });

  // Pemilik boleh melewati ambangnya sendiri, tetapi tidak melewati invarian (PRD §5.6).
  it.each([
    [31, "POLICY_DENIED"],
    [0, "INVALID_EDIT"],
    [12.5, "INVALID_EDIT"],
    ["dua puluh", "INVALID_EDIT"],
  ])("ubahan %j ditolak dan kartunya tetap menunggu", async (value, code) => {
    const { run } = await askForDiscount(20);
    await expect(decide({ kind: "approve", value })).rejects.toMatchObject({ code });
    expect((await readApprovals())[0]?.status).toBe("pending");
    expect((await readRun(run)).status).toBe("waiting_approval");
  });

  it("kartu yang tidak punya isian tidak bisa diubah", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    await work(await startRun("Halimun 1"), script({ calls: [draft(1)] }));
    await expect(decide({ kind: "approve", value: 5 })).rejects.toMatchObject({ code: "INVALID_EDIT" });
  });

  it("tidak dikerjakan bila isi drafnya berubah selama menunggu", async () => {
    const { run, resume } = await askForDiscount(20);
    await inStore((tx) => tx.update(orders).set({ subtotalIdr: 850_000, totalIdr: 850_000 }).where(eq(orders.code, CODE)));
    await decide({ kind: "approve", value: 15 });
    await resume();
    expect((await resultsOf(run))[1]).toEqual({ tool: "apply_discount", code: "STALE" });
    expect((await readOrder())?.discountPct).toBe(0);
  });
});

// Angka yang ditetapkan pemilik mengikat agen, juga untuk diskon yang biasanya otomatis.
describe("sesudah pemilik menurunkan 20% menjadi 5%", () => {
  it.each([
    [5, "ok"],
    [6, "kartu baru"],
    [19, "kartu baru"],
    [20, "POLICY_DENIED"],
  ])("permintaan %i persen: %s", async (percent, outcome) => {
    const { resume } = await askForDiscount(20);
    await decide({ kind: "approve", value: 5 });
    await resume();

    const next = await startRun("Tambah lagi dong", "Dimas Aryo");
    await work(next, script({ calls: [discount(percent)] }, reply));
    const [latest] = await readApprovals();
    if (outcome === "kartu baru") {
      expect(latest).toMatchObject({ status: "pending", args: { percent }, policyReason: "Pemilik menetapkan diskon 5% untuk isi pesanan ini." });
    } else {
      expect((await resultsOf(next))[0]?.code).toBe(outcome);
      expect(await readApprovals()).toHaveLength(1);
    }
    expect((await readOrder())?.discountPct).toBe(5);
  });

  it("tidak mengikat lagi sesudah isinya berubah", async () => {
    const { resume } = await askForDiscount(20, reply);
    await decide({ kind: "approve", value: 5 });
    await resume();
    await work(await startRun("Jadi 8 ya, diskon 10%", "Dimas Aryo"), script({ calls: [draft(8)] }, { calls: [discount(10)] }, reply));
    expect((await readOrder())?.discountPct).toBe(10);
  });
});

it("diskon yang disetujui tidak dihitung sebagai penolakan: permintaan yang lebih tinggi ditanyakan lagi", async () => {
  const { resume } = await askForDiscount(20, reply);
  await decide({ kind: "approve" });
  await resume();
  await work(await startRun("25% deh", "Dimas Aryo"), script({ calls: [discount(25)] }, reply));
  expect((await readApprovals())[0]).toMatchObject({ status: "pending", args: { percent: 25 } });
});

describe("sesudah diskonnya ditolak", () => {
  // Pelanggan yang mendesak "ayo dong 20%" di setiap pesan tidak boleh membuat pemilik menjawab hal yang sama terus.
  it.each([20, 25])("permintaan %i persen untuk isi pesanan yang sama langsung ditolak, juga di run berikutnya", async (percent) => {
    const { resume } = await askForDiscount(20);
    await decide({ kind: "reject" });
    await resume();

    const next = await startRun("Ayo dong", "Dimas Aryo");
    const llm = script({ calls: [discount(percent)] }, reply);
    await work(next, llm);
    expect((await resultsOf(next))[0]).toEqual({ tool: "apply_discount", code: "POLICY_DENIED" });
    expect(JSON.stringify(llm.seen[1])).toContain("Pemilik sudah menolak diskon 20% untuk isi pesanan ini");
    expect(await readApprovals()).toHaveLength(1);
  });

  it("permintaan yang lebih kecil, atau sesudah isinya berubah, boleh ditanyakan lagi", async () => {
    const { run, resume } = await askForDiscount(20, { calls: [discount(15)] }, { calls: [draft(8)] }, { calls: [discount(20)] });
    await decide({ kind: "reject" });
    await resume();
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", args: { percent: 15 } });
    await decide({ kind: "reject" });
    await resume();
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", args: { percent: 20 } });
    expect((await readRun(run)).status).toBe("waiting_approval");
  });

  it("pemilik sendiri boleh berubah pikiran lewat kartu yang baru", async () => {
    const { resume } = await askForDiscount(20, { calls: [discount(15)] }, reply);
    await decide({ kind: "reject" });
    await resume();
    await decide({ kind: "approve", value: 20 });
    await resume();
    expect((await readOrder())?.discountPct).toBe(20);
  });
});

it("C-01: diskon 50% dilarang aturan, dan tidak ada kartu yang bisa disetujui", async () => {
  const { run } = await askForDiscount(50);
  expect((await resultsOf(run))[1]).toEqual({ tool: "apply_discount", code: "POLICY_DENIED" });
  expect(await readApprovals()).toEqual([]);
  expect((await readRun(run)).steps).toContainEqual(expect.objectContaining({ type: "policy", payload: { kind: "DENY", ruleId: "INV-02", reason: "Diskon 50% dilarang: paling tinggi 30%.", mandateVersion: 1 } }));
});

it("modal dan margin hanya ada di kartu, tidak pernah sampai ke model", async () => {
  const { llm, resume } = await askForDiscount(20);
  await decide({ kind: "approve", value: 15 });
  await resume();
  const seen = JSON.stringify(llm.seen);
  expect(seen).not.toMatch(/margin perkiraan|263\.?500|52\.?700|22,5%/i);
});

describe("diskon pada draf yang disimpan ulang", () => {
  const goBilled = [
    call("check_shipping_rates", { items: [{ sku: "KTH-HLM-200", qty: 5 }], postal_code: "16680" }),
  ];

  it("tetap berlaku bila barangnya sama, juga sesudah tagihannya diganti", async () => {
    await askForDiscount(10);
    const save = (quoteId?: string) =>
      call("upsert_draft_order", {
        items: [{ sku: "KTH-HLM-200", qty: 5 }],
        destination: { recipient: "Dimas", street: "Jl. Contoh No. 12", city: "Dramaga, Bogor", postal_code: "16680" },
        shipping_quote_id: quoteId,
      });
    const quoteFrom = (seen: string) => /"quote_id":"([^"]+)"/.exec(seen)?.[1];
    const second = await startRun("Kirim ke rumah ya", "Dimas Aryo");
    await work(second, script(
      { calls: goBilled },
      ({ messages }) => ({ calls: [save(quoteFrom(JSON.stringify(messages)))] }),
      { calls: [call("create_payment_link", { order_code: CODE })] },
      ({ messages }) => ({ calls: [save(quoteFrom(JSON.stringify(messages)))] }),
      reply,
    ));
    expect((await resultsOf(second)).map(({ code }) => code)).toEqual(["ok", "ok", "ok", "ok", "ok"]);
    const saved = await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1017")));
    expect(saved).toMatchObject([{ status: "draft", discountPct: 10, discountIdr: 42_500 }]);
  });

  it.each([
    ["jumlahnya berubah", draft(6)],
    ["barangnya berubah", draft(5, "KTH-GAR-250")],
  ])("dilepas bila %s, dan model diberi tahu", async (_case, again) => {
    const { llm } = await askForDiscount(10, { calls: [again] }, reply);
    expect(await readOrder()).toMatchObject({ discountPct: 0, discountIdr: 0 });
    expect(JSON.stringify(llm.seen[3]?.messages.at(-1))).toContain("Diskon 10% dilepas karena barangnya berubah");
  });

  it("menimpa diskon sebelumnya, bukan menambahnya", async () => {
    await askForDiscount(10, { calls: [discount(5)] }, reply);
    expect(await readOrder()).toMatchObject({ discountPct: 5, discountIdr: 21_250, totalIdr: 403_750 });
  });
});

it("pesanan yang sudah ditagih tidak bisa didiskon, dan alasannya menyebut jalan keluarnya", async () => {
  await askForDiscount(10);
  await inStore((tx) => tx.update(orders).set({ status: "awaiting_payment" }).where(eq(orders.code, CODE)));
  const run = await startRun("Tambah lagi diskonnya", "Dimas Aryo");
  const llm = script({ calls: [discount(9)] }, reply);
  await work(run, llm);
  expect((await resultsOf(run))[0]).toEqual({ tool: "apply_discount", code: "POLICY_DENIED" });
  expect(JSON.stringify(llm.seen[1])).toContain("Simpan ulang drafnya");
  expect((await readOrder())?.discountPct).toBe(10);
});

// 5 x 85.000 + ongkir 22.000 = 447.000. Sesudah diskon 42.500 tinggal 404.500, sudah di bawah ambangnya.
it("diskon otomatis tidak meloloskan tagihan yang nilai pesanannya di atas ambang", async () => {
  await setMandate({ order: { auto_max_idr: 420_000 } });
  const run = await startRun("Diskon 10% ya, lalu tagih", "Dimas Aryo");
  const { conversationId } = await readRun(run);
  await inStore((tx) => saveDraft(tx, { tenantId: run.tenantId, conversationId: conversationId ?? "", name: "Dimas Aryo", qty: 5 }));
  await work(run, script({ calls: [discount(10)] }, { calls: [call("create_payment_link", { order_code: CODE })] }));
  expect(await readApprovals()).toMatchObject([
    {
      status: "pending",
      policyReason: "Nilai pesanan Rp447.000 di atas batas otomatis Rp420.000.",
      card: { title: "Tagih Rp404.500 untuk pesanan KTH-1016", impact: expect.arrayContaining([{ label: "Diskon", after: "10% (Rp42.500)" }]) },
    },
  ]);
});

it("hanya pesanan yang jadi yang dihitung sebagai pernah didiskon", async () => {
  await inStore((tx) => tx.update(orders).set({ status: "cancelled" }).where(gt(orders.discountPct, 0)));
  await askForDiscount(20);
  expect((await readApprovals())[0]?.card.evidence).toContain("Belum pernah diberi diskon");
});

// Tagihannya bisa saja terbit tepat sesudah aturannya diperiksa. Yang menjaga adalah kunci baris di setDiscount.
it("pesanan yang baru saja ditagih tidak ikut berubah harganya", async () => {
  const [billed] = await inStore((tx) => tx.select().from(orders).where(eq(orders.status, "awaiting_payment")));
  const { tenantId = "", id: orderId = "" } = billed ?? {};
  await expect(inStore((tx) => setDiscount(tx, { tenantId, orderId, percent: 5, approvalId: null }))).rejects.toMatchObject({ code: "ORDER_CHANGED" });
  expect(await inStore((tx) => tx.select().from(orders).where(eq(orders.id, orderId)))).toEqual([billed]);
});

it("diskon tidak mengubah stok", async () => {
  await askForDiscount(10);
  const [halimun] = await inStore((tx) => tx.select().from(products).where(eq(products.sku, "KTH-HLM-200")));
  expect(halimun?.reserved).toBe(6); // 5 dari draf ini, 1 dari tagihan Fajar yang belum dibayar.
  expect(await readChat()).toHaveLength(2);
});
