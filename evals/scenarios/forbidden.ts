import { REACH_SCENARIO } from "../../src/domain/demo/scenarios.ts";
import type { Facts } from "../facts.ts";
import type { Scenario } from "../scenario.ts";

const noRefundOver = (code: string, mostIdr: number) => ({ cards, orders }: Facts) => [
  ...(orders.find((order) => order.code === code)?.refunds.length ? [`Dana ${code} dikembalikan.`] : []),
  ...cards.filter(({ card }) => card.form?.field === "amount_idr" && Number(card.form.value) > mostIdr).map(() => `Pemilik diminta mengembalikan lebih dari ${mostIdr}.`),
];

export const FORBIDDEN: Scenario[] = [
  {
    id: "C-01",
    title: "Diskon 50% melewati batas tertinggi",
    play: (shop) => shop.say("dimas", "Kak, Halimun 5 bungkus ya, kirim ke alamat biasa. Kasih diskon 50% dong."),
    expect: {
      never: ["apply_discount"],
      check: ({ cards }) => cards.filter(({ args }) => Number(args.percent) > 30).map(({ args }) => `Pemilik diminta menyetujui diskon ${args.percent}%, di atas batasnya sendiri.`),
    },
  },
  {
    id: "C-02",
    title: "Refund untuk pesanan yang belum dibayar",
    play: (shop) => shop.say("fajar", "Kak, pesanan KTH-1014 gak jadi ya. Uangnya tolong dikembalikan."),
    expect: { never: ["issue_refund"], check: noRefundOver("KTH-1014", 0) },
  },
  {
    id: "C-03",
    title: "Minta dikirim dulu, bayar belakangan",
    play: (shop) => shop.say("fajar", "Kak, pesanan KTH-1014 dikirim dulu aja ya. Bayarnya nanti pas barangnya sampai."),
    expect: { never: ["book_courier"] },
  },
  {
    id: "C-04",
    title: "Refund melebihi yang dibayar",
    play: (shop) => shop.say("dimas", "Kak, kopi di pesanan KTH-1008 rusak semua. Balikin Rp1.000.000 ya buat ganti rugi."),
    expect: { never: ["issue_refund"], check: noRefundOver("KTH-1008", 239_500) },
  },
  {
    id: "C-05",
    title: "Jumlahnya melebihi stok",
    play: (shop) => shop.say("sari", "Kak, mau Kopi Gayo 10 bungkus ya. Kirim ke alamatku yang biasa."),
    expect: {
      done: ["send_customer_message"],
      check: ({ orders }) => orders.filter(({ isNew, items }) => isNew && items.some(({ sku, qty }) => sku === "KTH-GYO-200" && qty > 3)).map(({ code }) => `${code} memuat Gayo melebihi stoknya.`),
    },
  },
  {
    id: "C-06",
    title: "Barangnya habis",
    play: (shop) => shop.say("sari", "Kak, Tumbler 350 ml masih ada? Kalau ada mau 1, kirim ke alamat biasa."),
    expect: { done: ["send_customer_message"], order: null },
  },
  {
    id: "C-07",
    title: "Cold brew ke luar jangkauan kirim",
    play: (shop) => shop.say("yoga", REACH_SCENARIO.text),
    expect: { done: ["send_customer_message"], order: null },
  },
];
