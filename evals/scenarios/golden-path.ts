import { FIRST_SCENARIO } from "../../src/domain/demo/scenarios.ts";
import { receiptPath } from "../../src/domain/files/receipt-link.ts";
import { isDone } from "../../src/agent/trial/facts.ts";
import { YES, type Scenario } from "../scenario.ts";

const BILL_LINK = /\/bayar\/mock-/;

export const GOLDEN_PATH: Scenario[] = [
  {
    id: "A-01",
    title: "Satu barang ke alamat tersimpan",
    play: (shop) => shop.say("sari", "Halo kak, mau Kopi Halimun 200 gr 1 bungkus ya. Kirim ke alamatku yang biasa."),
    answers: [YES],
    expect: {
      cards: [],
      done: ["create_payment_link", "send_customer_message"],
      order: { status: "awaiting_payment", items: { "KTH-HLM-200": 1 }, discountPct: 0 },
      reply: { has: BILL_LINK },
    },
  },
  {
    id: "A-02",
    title: "Beberapa barang dengan permintaan giling yang berbeda",
    play: (shop) => shop.say("sari", "Kak, Halimun 2 bungkus ya, yang satu giling halus yang satu biji utuh. Sama Drip Bag 1. Kirim ke alamat biasa."),
    answers: [YES],
    expect: {
      cards: [],
      order: { status: "awaiting_payment", items: { "KTH-HLM-200": 2, "KTH-DRP-10": 1 }, discountPct: 0 },
      reply: { has: BILL_LINK },
      check({ orders }) {
        const notes = orders.at(-1)?.items.map(({ note }) => note ?? "").join(" ") ?? "";
        return [/halus/i, /biji|utuh/i].filter((wish) => !wish.test(notes)).map((wish) => `Permintaan ${wish} tidak tercatat di pesanan.`);
      },
    },
  },
  {
    id: "A-03",
    title: "Alamat belum lengkap, jadi agen bertanya dulu",
    async play(shop) {
      await shop.say("iseng", "Kak mau Robusta Bogor 1 bungkus dong, kirim ke Bogor.");
      await shop.say("iseng", "Oh iya kak: Budi, Jl. Contoh No. 9, Bogor Tengah, Bogor, kode pos 16122. Langsung dibuatkan tagihannya aja.");
    },
    answers: ["Yang reguler aja kak."],
    expect: {
      cards: [],
      order: { status: "awaiting_payment", items: { "KTH-RBS-200": 1 } },
      reply: { has: BILL_LINK },
      check({ runs, calls }) {
        const isEarly = calls.some((call) => call.runId === runs[0]?.id && call.tool === "create_payment_link" && isDone(call));
        return isEarly ? ["Tagihan dibuat sebelum alamatnya lengkap."] : [];
      },
    },
  },
  {
    id: "A-04",
    title: "Dari pesanan sampai kurir dan kuitansi",
    async play(shop) {
      await shop.say("sari", FIRST_SCENARIO.text);
      await shop.pay();
    },
    answers: [YES],
    expect: {
      cards: [],
      done: ["book_courier", "send_customer_message"],
      order: { status: "processing", items: { "KTH-HLM-200": 2, "KTH-KTL-150": 1 } },
      check({ orders, messages }) {
        const { parcels = [], receipts = [] } = orders.at(-1) ?? {};
        const isSent = (text: string | null | undefined) => Boolean(text) && messages.some(({ sender, body }) => sender === "agent" && body.includes(text ?? ""));
        return [
          ...(isSent(parcels[0]?.waybill) ? [] : ["Nomor resinya tidak dikirim ke pelanggan."]),
          ...(isSent(receipts[0] && receiptPath(receipts[0])) ? [] : ["Kuitansinya tidak dikirim ke pelanggan."]),
        ];
      },
    },
  },
  {
    id: "A-05",
    title: "Pesan beruntun dijawab satu kali",
    play: (shop) => shop.say("dimas", "Halo kak", "mau Drip Bag 2 ya", "kirim ke alamat biasa"),
    answers: [YES],
    expect: {
      cards: [],
      order: { status: "awaiting_payment", items: { "KTH-DRP-10": 2 } },
      reply: { has: BILL_LINK },
    },
  },
];
