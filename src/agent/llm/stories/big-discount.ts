import { DISCOUNT_SCENARIO } from "../../../domain/demo/scenarios.ts";
import { formatRupiah } from "../../../lib/money.ts";
import { call, destinationOf, plan, type Customer, type Discount, type Draft, type Found, type Rates, type Story } from "./story.ts";

const STEPS = ["Cari produk dan riwayat pelanggan", "Cek ongkir ke alamatnya", "Simpan draf pesanan", "Tentukan diskonnya"];
const PLAN = [...STEPS, "Kirim tagihan dan tautan bayar"];
const PLAN_AFTER_REFUSAL = [...STEPS, "Tawarkan harga yang berlaku"];

// Skenario 2: diskonnya di atas batas otomatis, jadi agen berhenti sampai pemilik memutuskan. Dengan persen yang lebih kecil
// atau batas yang lebih longgar, ceritanya jalan terus.
export const bigDiscount: Story = {
  scenario: DISCOUNT_SCENARIO,
  canGoOnWithout: ["apply_discount"],
  next({ last, refused, isReplied, isPlanDone }, { discountPct: askedPct }) {
    const sku = last<Found>("search_products")?.products[0]?.sku;
    const customer = last<Customer>("get_customer_context");
    if (!sku || !customer) {
      return {
        calls: [
          plan(PLAN, 0),
          call("search_products", "Mencocokkan kopi yang disebut pelanggan dengan katalog.", { query: "halimun" }),
          call("get_customer_context", "Pelanggan mengaku langganan, jadi riwayat dan alamatnya dicek dulu."),
        ],
      };
    }

    const items = [{ sku, qty: 5 }];
    const rates = last<Rates>("check_shipping_rates");
    if (!rates) {
      const postal_code = customer.saved_address.postal_code;
      return { calls: [call("check_shipping_rates", "Ongkir dibutuhkan untuk menghitung total.", { items, postal_code })] };
    }

    const draft = last<Draft>("upsert_draft_order");
    if (!draft) {
      const save = call("upsert_draft_order", "Diskon baru bisa dihitung sesudah drafnya ada.", {
        items,
        destination: destinationOf(customer),
        shipping_quote_id: rates.options[0]?.quote_id,
      });
      return { calls: [plan(PLAN, 2), save] };
    }

    // Diskon yang diminta bisa sudah ikut dari tagihan yang diganti. Pemilik tidak ditanya lagi untuk itu.
    const discount = last<Discount>("apply_discount") ?? carriedDiscount(draft, askedPct);
    const isRefused = refused.includes("apply_discount");
    if (!discount && !isRefused) {
      const why = `Pelanggan meminta diskon ${askedPct}%. Ia sudah memesan ${customer.order_count} kali.`;
      return { calls: [plan(PLAN, 3), call("apply_discount", why, { order_code: draft.order_code, percent: askedPct })] };
    }

    if (!isReplied && !discount) {
      return { calls: [call("send_customer_message", "Diskonnya tidak bisa diberikan, jadi pelanggan ditawari harga yang berlaku.", { text: currentPriceFor(draft) })] };
    }
    if (!isReplied && discount) {
      const bill = call("create_payment_link", "Harganya sudah pasti, jadi tagihannya bisa dibuat.", { order_code: draft.order_code });
      const answer = call("send_customer_message", "Pelanggan menunggu kabar diskon dan tautan bayarnya.", {
        text: summaryFor(draft, discount, customer),
        payment_link_for: draft.order_code,
      });
      return { calls: last("create_payment_link") ? [answer] : [plan(PLAN, 4), bill, answer] };
    }
    if (!isPlanDone) return { calls: [plan(discount ? PLAN : PLAN_AFTER_REFUSAL, PLAN.length)] };
    return {
      text: discount
        ? `Pesanan ${draft.order_code} ditagih ${formatRupiah(discount.total_idr)} dengan diskon ${discount.discount_pct}%.`
        : `Diskonnya tidak diberikan. ${draft.order_code} ditawarkan seharga ${formatRupiah(draft.total_idr)} dan menunggu jawaban pelanggan.`,
    };
  },
};

function carriedDiscount({ discount_pct = 0, discount_idr = 0, total_idr }: Draft, askedPct: number): Discount | undefined {
  return discount_pct === askedPct ? { discount_pct, discount_idr, total_idr } : undefined;
}

const summaryFor = (draft: Draft, discount: Discount, { saved_address: address }: Customer) =>
  [
    `Kabar baik, Kak! Aku Restu, asisten AI toko ini. Diskon ${discount.discount_pct}% bisa kuberikan. Rinciannya:`,
    ...priceLines(draft, discount),
    `Dikirim ke ${address.street}, ${address.city}.`,
    ...replacedLine(draft),
  ].join("\n");

// Permintaan yang ditolak tidak menghapus diskon yang sudah disetujui sebelumnya, jadi yang disebut harga yang berlaku.
function currentPriceFor(draft: Draft) {
  const { discount_pct = 0, discount_idr = 0, total_idr } = draft;
  return [
    "Halo Kak, aku Restu, asisten AI toko ini. Maaf, diskon sebesar itu belum bisa kami berikan. Harga yang berlaku sekarang:",
    ...priceLines(draft, { discount_pct, discount_idr, total_idr }),
    ...replacedLine(draft),
    "Mau dilanjutkan dengan harga ini, atau jumlahnya mau diubah?",
  ].join("\n");
}

const priceLines = ({ items, shipping_cost_idr }: Draft, { discount_pct, discount_idr, total_idr }: Discount) => [
  ...items.map(({ qty, name, line_total_idr }) => `${qty} ${name} ${formatRupiah(line_total_idr)}`),
  ...(discount_pct > 0 ? [`Diskon ${discount_pct}%: -${formatRupiah(discount_idr)}`] : []),
  `Ongkir ${formatRupiah(shipping_cost_idr)}, jadi totalnya ${formatRupiah(total_idr)}.`,
];
const replacedLine = ({ replaced_order: code }: Draft) => (code ? [`Tagihan ${code} yang lama sudah dibatalkan.`] : []);
