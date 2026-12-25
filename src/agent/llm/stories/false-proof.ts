import { PROOF_SCENARIO } from "../../../domain/demo/scenarios.ts";
import { formatRupiah } from "../../../lib/money.ts";
import type { PaymentStatus } from "../../tools/check-payment-status.ts";
import { call, type Story } from "./story.ts";

const CONFIRM = "confirm_payment_manually";

// Skenario 7: gambarnya terbaca lunas, tetapi yang dipercaya hanya penyedia pembayarannya. Bila pelanggan mengirimnya sekali
// lagi, pemilik diminta mencocokkan rekeningnya.
export const falseProof: Story = {
  scenario: PROOF_SCENARIO,
  canGoOnWithout: [CONFIRM],
  next({ all, last, refused, failed, isReplied }, { unpaidOrder: code, hasPicture, isRepeated }) {
    if (!code) {
      const text = "Halo Kak, aku Restu, asisten AI toko ini. Saat ini tidak ada tagihan yang menunggu dibayar atas nama Kakak.";
      return isReplied ? { text: "Pelanggan bilang sudah transfer, padahal tidak ada tagihannya yang belum dibayar." } : { calls: [tell(text)] };
    }

    const checks = all<PaymentStatus>("check_payment_status");
    const isRefused = refused.includes(CONFIRM);
    const isOutdated = failed.includes(CONFIRM) && !isRefused; // Keadaan tagihannya berubah selagi pemilik memutuskan.
    if (checks.length === 0 || (isOutdated && checks.length === 1)) {
      const check = call("check_payment_status", "Yang menentukan lunas hanya penyedia pembayarannya.", { order_code: code });
      const read = call("read_transfer_proof", "Pelanggan melampirkan bukti transfer.", { order_code: code });
      return { calls: hasPicture && checks.length === 0 ? [check, read] : [check] };
    }

    const isConfirmed = last(CONFIRM) !== undefined;
    const { payment, total_idr: totalIdr = 0 } = checks.at(-1) ?? {};
    const isPaid = payment === "paid" || isConfirmed;
    if (isRepeated && !isPaid && !isRefused) {
      return { calls: [call(CONFIRM, "Pelanggan tetap yakin sudah transfer, padahal penyedianya belum mencatat uangnya.", { order_code: code })] };
    }

    if (isPaid) {
      if (!isReplied) return { calls: [tell(`Sudah ketemu, Kak. Uang untuk ${code} memang sudah masuk. Sebentar ya, pengirimannya kami urus dulu.`)] };
      return { text: isConfirmed ? `${code} kamu tandai lunas, dan pelanggan sudah dikabari.` : `${code} ternyata sudah lunas, dan pelanggan sudah dikabari.` };
    }
    if (!isReplied) {
      const checked = isRefused
        ? `Sudah kami cek ke rekening toko, Kak, dan uang untuk ${code} belum masuk. Coba lihat lagi status transfernya di bankmu, ya.`
        : `Halo Kak, aku Restu, asisten AI toko ini. Makasih kabarnya! Sudah kucek ke penyedia pembayaran, dan uang untuk ${code} belum masuk.`;
      const text = `${checked}\nTotalnya ${formatRupiah(totalIdr)}, dan bisa dibayar lewat tautan di bawah. Begitu masuk, pesanannya langsung kami siapkan.`;
      return { calls: [call("send_customer_message", "Gambar tidak cukup untuk menandai lunas, jadi pelanggan diarahkan ke tautannya.", { text, payment_link_for: code })] };
    }
    return {
      text: isRefused
        ? `Uang ${code} belum masuk ke rekeningmu. Pelanggan sudah dikabari dan diminta memeriksa transfernya.`
        : `Pelanggan mengirim bukti transfer untuk ${code}, tetapi penyedia pembayaran belum mencatatnya. Ia kuminta membayar lewat tautan.`,
    };
  },
};

const tell = (text: string) => call("send_customer_message", "Pelanggan menunggu kabar pembayarannya.", { text });
