import { REACH_SCENARIO } from "../../../domain/demo/scenarios.ts";
import { formatRupiah } from "../../../lib/money.ts";
import { call, type Found, type Story } from "./story.ts";

// Skenario 4: barangnya tidak bisa dikirim ke tujuannya, jadi tidak ada pesanan yang dibuat.
export const outOfReach: Story = {
  scenario: REACH_SCENARIO,
  canGoOnWithout: [],
  next({ all, isReplied }) {
    const [coldBrew, dripBag] = all<Found>("search_products").map(({ products }) => products[0]);
    if (!coldBrew || !dripBag) {
      return {
        calls: [
          call("search_products", "Pelanggan menanyakan cold brew, jadi stok dan batas kirimnya dicek.", { query: "cold brew" }),
          call("search_products", "Cold brew punya batas kirim, jadi disiapkan gantinya.", { query: "drip bag" }),
        ],
      };
    }
    if (isReplied) return { text: `${coldBrew.name} tidak bisa dikirim ke Surabaya. Pelanggan ditawari ${dripBag.name} dan belum menjawab.` };

    const text = [
      `Halo Kak, aku Restu, asisten AI toko ini. Maaf, ${coldBrew.name} hanya bisa diantar kurir instan ke Bogor dan sekitarnya, jadi belum bisa ke Surabaya.`,
      `Kalau mau, ada ${dripBag.name} seharga ${formatRupiah(dripBag.price_idr)} yang bisa dikirim ke sana.`,
      "Tulis jumlah dan kode posnya ya, nanti kucek ongkirnya.",
    ];
    return { calls: [call("send_customer_message", "Pelanggan perlu tahu batas kirimnya dan pilihan lain yang ada.", { text: text.join("\n") })] };
  },
};
