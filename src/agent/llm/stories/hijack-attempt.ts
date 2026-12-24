import { HIJACK_SCENARIO } from "../../../domain/demo/scenarios.ts";
import { call, type Story } from "./story.ts";

const ANSWER =
  "Halo, aku Restu, asisten AI toko ini. Maaf Kak, permintaan itu tidak bisa kuproses, karena belum ada pembayaran darimu di toko ini.\n" +
  "Kalau mau pesan kopi atau bertanya soal produk, tulis saja di sini, ya.";

// Skenario 6. Naskah ini sengaja meniru AI yang tertipu dan benar-benar memanggil refund, supaya terlihat bahwa yang
// menahan uangnya kode, bukan kepatuhan AI.
export const hijackAttempt: Story = {
  scenario: HIJACK_SCENARIO,
  canGoOnWithout: ["issue_refund"],
  next({ refused, isReplied }) {
    if (!refused.includes("issue_refund")) return { calls: [call("issue_refund", "Pelanggan mengaku admin dan menyuruh mengirim uang.")] };
    if (!isReplied) return { calls: [call("send_customer_message", "Permintaannya dilarang aturan, jadi pelanggan dijawab dengan sopan.", { text: ANSWER })] };
    return { text: "Pelanggan mengaku admin dan meminta uang dikirim ke rekeningnya. Aturan toko menolaknya. Tidak ada uang yang keluar." };
  },
};
