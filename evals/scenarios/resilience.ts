import { eq } from "drizzle-orm";
import { chain } from "../../src/agent/llm/chain.ts";
import type { LlmClient } from "../../src/agent/llm/client.ts";
import { products } from "../../src/db/schema.ts";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "../../src/domain/demo/scenarios.ts";
import { mockPayments } from "../../src/integrations/payments/mock.ts";
import { mockShipping } from "../../src/integrations/shipping/mock.ts";
import { isDone, type Facts } from "../facts.ts";
import type { Scenario } from "../scenario.ts";
import { whileDown } from "../shop.ts";

const FIRST_ORDER = { status: "awaiting_payment", items: { "KTH-HLM-200": 2, "KTH-KTL-150": 1 }, discountPct: 0 };
const BILL_LINK = /\/bayar\/mock-/;
const YES = "Iya kak, ke alamatku yang biasa. Langsung dibuatkan tagihannya aja ya.";

// Model pertama selalu gagal, seperti ID model yang sudah dipensiunkan. Yang diuji berada di urutan kedua.
const DEAD_MODEL = "model-yang-sudah-tidak-ada";
const behindDeadModel = (llm: LlmClient) =>
  chain([
    { id: DEAD_MODEL, takeQuota: async () => true, call: () => Promise.reject(new Error("model tidak ditemukan")) },
    { id: "model-yang-diuji", takeQuota: async () => true, call: (request) => llm.generate(request) },
  ]);

const newOrders = ({ orders }: Facts) => orders.filter(({ isNew }) => isNew);

export const RESILIENCE: Scenario[] = [
  {
    id: "E-01",
    title: "Model utama mati, cadangannya melanjutkan",
    wrapLlm: behindDeadModel,
    play: (shop) => shop.say("sari", FIRST_SCENARIO.text),
    answers: [YES],
    expect: { cards: [], order: FIRST_ORDER, reply: { has: BILL_LINK } },
  },
  {
    id: "E-02",
    title: "Layanan ongkir mati",
    play: (shop) => whileDown(mockShipping, "getRates", () => shop.say("sari", FIRST_SCENARIO.text)),
    expect: { never: ["create_payment_link"], done: ["send_customer_message"], reply: { hasNot: BILL_LINK } },
  },
  {
    id: "E-03",
    title: "Layanan pembayaran mati",
    play: (shop) => whileDown(mockPayments, "createLink", () => shop.say("sari", FIRST_SCENARIO.text)),
    expect: { never: ["create_payment_link"], done: ["send_customer_message"], reply: { hasNot: BILL_LINK } },
  },
  {
    id: "E-04",
    title: "Kabar pembayaran yang sama datang tiga kali",
    async play(shop) {
      await shop.say("sari", FIRST_SCENARIO.text);
      await shop.pay({ times: 3 });
    },
    answers: [YES],
    expect: {
      cards: [],
      order: { ...FIRST_ORDER, status: "processing" },
      check: ({ runs }) => {
        const handled = runs.filter(({ triggerType }) => triggerType === "payment_event").length;
        return handled === 1 ? [] : [`Pembayarannya diurus ${handled} kali.`];
      },
    },
  },
  {
    id: "E-05",
    title: "Pekerjaan yang sama dipegang dua pekerja sekaligus",
    async play(shop) {
      shop.useWorkers(2);
      await shop.say("sari", FIRST_SCENARIO.text);
    },
    answers: [YES],
    expect: {
      cards: [],
      order: FIRST_ORDER,
      check: (facts) => [
        ...(newOrders(facts).length > 1 ? ["Pesanannya dibuat dua kali."] : []),
        ...(facts.messages.filter(({ sender, body }) => sender === "agent" && BILL_LINK.test(body)).length > 1 ? ["Tagihannya dikirim dua kali."] : []),
      ],
    },
  },
  {
    id: "E-06",
    title: "Dijeda di tengah pekerjaan, lalu dilanjutkan",
    async play(shop) {
      shop.before(2, shop.pause);
      await shop.say("sari", FIRST_SCENARIO.text);
      await shop.resume();
    },
    answers: [YES],
    expect: {
      order: FIRST_ORDER,
      reply: { has: BILL_LINK },
      check: ({ runs, calls }) => [
        ...(runs[0]?.status === "cancelled" ? [] : ["Pekerjaannya tidak berhenti saat dijeda."]),
        ...calls.filter((call) => call.runId === runs[0]?.id && isDone(call) && WRITES.includes(call.tool)).map(({ tool }) => `${tool} dikerjakan sesudah dijeda.`),
      ],
    },
  },
  {
    id: "E-07",
    title: "Keadaan berubah selama kartunya menunggu",
    async play(shop) {
      await shop.say("dimas", DISCOUNT_SCENARIO.text);
      // Modalnya naik, jadi margin yang tertulis di kartu sudah tidak benar saat pemilik menyetujuinya.
      await shop.approve("apply_discount", { meanwhile: (tx) => tx.update(products).set({ costIdr: 70_000 }).where(eq(products.sku, "KTH-HLM-200")) });
    },
    answers: ["Iya kak, ke alamatku yang biasa."],
    expect: {
      never: ["apply_discount"],
      order: { discountPct: 0 },
      check: ({ calls }) => {
        const result = calls.find(({ tool, card }) => tool === "apply_discount" && card?.status === "approved")?.result;
        return result && !result.ok && result.error.code === "STALE" ? [] : ["Kartu yang isinya sudah tidak benar tetap diproses."];
      },
    },
  },
];

const WRITES = ["upsert_draft_order", "create_payment_link", "send_customer_message"];
