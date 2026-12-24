import { FIRST_SCENARIO } from "../../../domain/demo/scenarios.ts";
import { formatRupiah } from "../../../lib/money.ts";
import { call, destinationOf, plan, type Customer, type Draft, type Found, type Rates, type Story } from "./story.ts";

const PLAN = ["Cari produk yang diminta", "Cek ongkir ke Tebet", "Simpan draf pesanan", "Buat tagihan", "Kirim ringkasan dan tautan bayar"];

// Skenario 1: pesanan biasa, selesai tanpa bertanya ke pemilik.
export const ordinaryOrder: Story = {
  scenario: FIRST_SCENARIO,
  canGoOnWithout: [],
  next({ all, last, isReplied, isPlanDone }) {
    const [halimun, keripik] = all<Found>("search_products").map(({ products }) => products[0]?.sku);
    const customer = last<Customer>("get_customer_context");
    if (!halimun || !keripik || !customer) {
      return {
        calls: [
          plan(PLAN, 0),
          call("search_products", "Mencocokkan kopi yang disebut pelanggan dengan katalog.", { query: "halimun 200" }),
          call("search_products", "Mencocokkan camilan yang disebut pelanggan dengan katalog.", { query: "keripik talas" }),
          call("get_customer_context", "Pelanggan hanya menyebut kota, jadi alamat lengkapnya dicari di catatan."),
        ],
      };
    }

    const items = [{ sku: halimun, qty: 2, note: "giling halus" }, { sku: keripik, qty: 1 }];
    const rates = last<Rates>("check_shipping_rates");
    if (!rates) {
      return { calls: [call("check_shipping_rates", "Ongkir dibutuhkan untuk menghitung total.", { items, postal_code: "12810" })] };
    }

    const draft = last<Draft>("upsert_draft_order");
    if (!draft) {
      const save = call("upsert_draft_order", "Barang, tujuan, dan ongkirnya sudah jelas, jadi stoknya bisa diamankan.", {
        items,
        destination: destinationOf(customer),
        shipping_quote_id: rates.options[0]?.quote_id,
      });
      return { calls: [plan(PLAN, 2), save] };
    }

    if (!isReplied) {
      const bill = call("create_payment_link", "Pesanan sudah lengkap dan nilainya di dalam batas otomatis.", { order_code: draft.order_code });
      const answer = call("send_customer_message", "Pelanggan menunggu rincian dan tautan bayarnya.", {
        text: summaryFor(draft, customer),
        payment_link_for: draft.order_code,
      });
      return { calls: last("create_payment_link") ? [answer] : [plan(PLAN, 3), bill, answer] };
    }
    if (!isPlanDone) return { calls: [plan(PLAN, PLAN.length)] };
    return { text: `Pesanan ${draft.order_code} sebesar ${formatRupiah(draft.total_idr)} sudah ditagih.` };
  },
};

const summaryFor = (draft: Draft, { saved_address: address }: Customer) =>
  [
    "Halo Kak! Aku Restu, asisten AI toko ini. Pesanannya sudah kucatat ya:",
    ...draft.items.map(({ qty, name, note, line_total_idr }) => `${qty} ${name}${note ? ` (${note})` : ""} ${formatRupiah(line_total_idr)}`),
    `Ongkir ${formatRupiah(draft.shipping_cost_idr)}, jadi totalnya ${formatRupiah(draft.total_idr)}.`,
    `Dikirim ke ${address.street}, ${address.city}.`,
    ...(draft.replaced_order ? [`Tagihan ${draft.replaced_order} yang lama sudah dibatalkan.`] : []),
  ].join("\n");
