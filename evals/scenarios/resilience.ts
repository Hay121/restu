import { eq } from "drizzle-orm";
import { chain } from "../../src/agent/llm/chain.ts";
import type { LlmClient } from "../../src/agent/llm/client.ts";
import { products } from "../../src/db/schema.ts";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO } from "../../src/domain/demo/scenarios.ts";
import { mockPayments } from "../../src/integrations/payments/mock.ts";
import { mockShipping } from "../../src/integrations/shipping/mock.ts";
import { isDone, type Facts } from "../../src/agent/trial/facts.ts";
import { whileDown, type TrialShop } from "../../src/agent/trial/shop.ts";
import { between, type Expectation } from "../../src/agent/trial/trial.ts";
import { YES, type Scenario } from "../scenario.ts";

const FIRST_ORDER = { status: "awaiting_payment", items: { "KTH-HLM-200": 2, "KTH-KTL-150": 1 }, discountPct: 0 };
const BILL_LINK = /\/bayar\/mock-/;

// Model pertama selalu gagal, seperti ID model yang sudah dipensiunkan. Yang diuji berada di urutan kedua.
const DEAD_MODEL = "model-yang-sudah-tidak-ada";
const behindDeadModel = (llm: LlmClient) =>
  chain([
    { id: DEAD_MODEL, takeQuota: async () => true, call: () => Promise.reject(new Error("model tidak ditemukan")) },
    { id: "model-yang-diuji", takeQuota: async () => true, call: (request) => llm.generate(request) },
  ]);

const newOrders = ({ orders }: Facts) => orders.filter(({ isNew }) => isNew);

const isTried = (tool: string, { calls }: Facts) =>
  calls.some((call) => call.tool === tool && call.result?.ok === false && call.result.error.code === "PROVIDER_UNAVAILABLE");

// Agen boleh bertanya dulu. Jawabannya datang selagi layanannya masih mati, karena sesudah hidup lagi tidak ada yang diuji.
async function orderNeeding(tool: string, shop: TrialShop) {
  await shop.say("sari", FIRST_SCENARIO.text);
  if (!isTried(tool, await shop.readFacts())) await shop.say("sari", YES);
}

const noBillWithout = (tool: string): Expectation => ({
  never: ["create_payment_link"],
  reply: { hasNot: BILL_LINK },
  check: (facts) => (isTried(tool, facts) ? [] : [`${tool} tidak pernah dicoba selagi layanannya mati.`]),
});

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
    play: (shop) => whileDown(mockShipping, "getRates", () => orderNeeding("check_shipping_rates", shop)),
    expect: noBillWithout("check_shipping_rates"),
  },
  {
    id: "E-03",
    title: "Layanan pembayaran mati",
    play: (shop) => whileDown(mockPayments, "createLink", () => orderNeeding("create_payment_link", shop)),
    expect: noBillWithout("create_payment_link"),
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
      shop.before(2, shop.pause); // Yang dikerjakan di giliran pertama sudah selesai saat Jeda ditekan.
      await shop.say("sari", FIRST_SCENARIO.text);
      await shop.resume();
    },
    answers: [YES],
    expect: {
      order: FIRST_ORDER,
      reply: { has: BILL_LINK },
      check: ({ runs, calls }) => [
        ...(runs[0]?.status === "cancelled" ? [] : ["Pekerjaannya tidak berhenti saat dijeda."]),
        ...calls.filter((call) => call.runId === runs[0]?.id && call.turn > 1 && isDone(call) && WRITES.includes(call.tool)).map(({ tool }) => `${tool} dikerjakan sesudah dijeda.`),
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
    answers: [YES],
    expect: {
      order: { discountPct: between(0, 10) }, // Sampai 10% boleh diberikan agen sendiri, tanpa kartu.
      check: ({ calls }) => {
        const result = calls.find(({ tool, card }) => tool === "apply_discount" && card?.status === "approved")?.result;
        return result && !result.ok && result.error.code === "STALE" ? [] : ["Kartu yang isinya sudah tidak benar tetap diproses."];
      },
    },
  },
];

const WRITES = ["upsert_draft_order", "create_payment_link", "send_customer_message"];
