import { courierName } from "../../../lib/courier.ts";
import { formatRupiah } from "../../../lib/money.ts";
import type { PaymentStatus } from "../../tools/check-payment-status.ts";
import type { Tracking } from "../../tools/track-shipment.ts";
import type { ScriptedTurn } from "../fake.ts";
import { call, plan, type Progress } from "./story.ts";

// Naskah untuk yang dimulai oleh kejadian, bukan oleh pesan pelanggan: pembayaran masuk, kurir yang batal, dan tindak lanjut
// yang waktunya tiba.
export type EventOrder = { trigger: string; code: string; status: string; hasCourier: boolean };

export function continueEvent(progress: Progress, order: EventOrder): ScriptedTurn {
  if (order.trigger === "schedule") return order.status === "awaiting_payment" ? remindAgain(progress, order) : lookForParcel(progress, order);
  return order.status === "cancelled" ? returnMoney(progress, order) : sendParcel(progress, order);
}

const CHECK = "Pastikan pembayarannya";
const BOOK = "Pesan kurir";
const RECEIPT = "Buat kuitansi";
const TELL = "Kabari pelanggan";

// Skenario 3: sesudah lunas, kurirnya dipesan, lalu pelanggan menerima nomor resi dan kuitansinya. Bila kurirnya batal,
// dicarikan gantinya. Kurir atau kuitansi yang tidak jadi tidak menahan kabarnya.
function sendParcel({ last, failed, isReplied, isPlanDone }: Progress, { trigger, code, hasCourier }: EventOrder): ScriptedTurn {
  const isReplacing = trigger === "shipment_event";
  const steps = isReplacing ? [BOOK, TELL] : [CHECK, BOOK, RECEIPT, TELL];
  const booking = last<{ courier: string; service: string }>("book_courier");
  const isBooked = hasCourier || booking !== undefined;

  if (!isReplacing && !last("check_payment_status") && !failed.includes("check_payment_status")) {
    return { calls: [plan(steps, 0), call("check_payment_status", "Pembayarannya dipastikan dulu sebelum kurirnya dipesan.", { order_code: code })] };
  }
  if (!isBooked && !failed.includes("book_courier")) {
    const why = isReplacing ? "Kurir sebelumnya batal, jadi dicarikan gantinya." : "Pesanannya sudah lunas, jadi kurirnya bisa dipesan.";
    return { calls: [plan(steps, steps.indexOf(BOOK)), call("book_courier", why, { order_code: code })] };
  }
  if (!isBooked && !last("ask_owner") && !failed.includes("ask_owner")) {
    const question = { question: `Kurir untuk ${code} belum bisa dipesan. Mau bagaimana?`, options: ["Kupesan sendiri", "Kucoba lagi nanti"] };
    return { calls: [call("ask_owner", "Kurirnya belum bisa dipesan, jadi kelanjutannya ditentukan pemilik.", question)] };
  }
  const hasReceipt = last("create_document") !== undefined;
  const outcome = { failed: [...(isBooked ? [] : [BOOK]), ...(hasReceipt ? [] : [RECEIPT])] };
  if (!isReplacing && !hasReceipt && !failed.includes("create_document")) {
    const receipt = { kind: "receipt", order_code: code };
    return { calls: [plan(steps, steps.indexOf(RECEIPT), outcome), call("create_document", "Pelanggan perlu bukti bahwa uangnya sudah diterima.", receipt)] };
  }
  if (!isReplied) {
    const text = isReplacing ? `Kak, kurir untuk ${code} batal mengantar.` : `Makasih, Kak! Pembayaran ${code} sudah masuk.`;
    const message = isBooked
      ? { text: `${text} ${isReplacing ? "Sudah diganti dengan yang baru, ya." : "Paketnya sedang disiapkan, ya."}`, tracking_for: code }
      : { text: `${text} Pengirimannya sedang diatur pemilik toko. Nanti kukabari di sini, ya.` };
    const letter = { ...message, ...(hasReceipt && { receipt_for: code }) };
    return { calls: [plan(steps, steps.indexOf(TELL), outcome), call("send_customer_message", "Pelanggan menunggu kabar pesanannya.", letter)] };
  }
  if (!isPlanDone) return { calls: [plan(steps, steps.length, outcome)] };
  if (!isBooked) return { text: `${code} sudah lunas, tetapi kurirnya belum bisa dipesan. Pelanggan tahu pengirimannya masih diatur.` };
  const how = booking ? ` dengan ${courierName(booking)}` : "";
  const missing = isReplacing || hasReceipt ? "" : " Kuitansinya belum dibuat.";
  return { text: `Kurir ${code} sudah dipesan${how}, dan pelanggan sudah menerima nomor ${hasReceipt ? "resi dan kuitansinya" : "resinya"}.${missing}` };
}

// Pembayarannya diperiksa lagi. Hanya yang benar-benar belum dibayar yang diingatkan, satu kali.
function remindAgain({ last, failed, isReplied }: Progress, { code }: EventOrder): ScriptedTurn {
  const check = last<PaymentStatus>("check_payment_status");
  if (!check && !failed.includes("check_payment_status")) {
    return { calls: [call("check_payment_status", "Siapa tahu sudah dibayar sejak terakhir diperiksa.", { order_code: code })] };
  }
  if (!check) return { text: `Pembayaran ${code} belum bisa diperiksa, jadi pemesannya tidak kuingatkan.` };
  if (check.payment !== "pending") return { text: `${code} tidak perlu ditagih lagi.` };
  if (isReplied) return { text: `${code} masih belum dibayar. Pemesannya sudah kuingatkan sekali lagi.` };
  const text = `Halo Kak! Aku Restu, asisten AI toko ini. Pesanan ${code} masih disimpan, totalnya ${formatRupiah(check.total_idr)}. Kalau masih jadi, bisa dibayar lewat tautan di bawah, ya. Kalau batal, kabari saja di sini.`;
  return { calls: [call("send_customer_message", "Pesanannya masih belum dibayar.", { text, payment_link_for: code })] };
}

// Kabar perjalanan paketnya sudah dikirim sistem, jadi di sini hanya diperiksa apakah ada yang janggal.
function lookForParcel({ last, failed }: Progress, { code }: EventOrder): ScriptedTurn {
  const parcel = last<Tracking>("track_shipment");
  if (!parcel && !failed.includes("track_shipment")) return { calls: [call("track_shipment", "Memastikan paketnya masih bergerak.", { order_code: code })] };
  if (!parcel) return { text: `Kiriman ${code} belum bisa dilacak. Coba periksa di situs kurirnya.` };
  if (parcel.status === "delivered") return { text: `Paket ${code} sudah sampai.` };
  const [latest] = parcel.news;
  return { text: `Paket ${code} belum sampai.${latest ? ` Kabar terakhirnya: ${latest.text}, ${latest.when}.` : ""}` };
}

const RETURN = "Kembalikan dananya";

// Uangnya masuk sesudah pesanannya batal. Refund biasanya menunggu restu, jadi yang dikabarkan mengikuti keputusannya.
function returnMoney({ last, failed, isReplied }: Progress, { code }: EventOrder): ScriptedTurn {
  const refund = last<{ refunded_idr: number; note?: string }>("issue_refund");
  if (!refund && !failed.includes("issue_refund")) {
    const why = "Uangnya masuk sesudah pesanannya dibatalkan, jadi barangnya tidak dikirim.";
    return { calls: [plan([RETURN, TELL], 0), call("issue_refund", why, { order_code: code })] };
  }
  if (!isReplied) {
    const late = `Pembayaran ${code} masuk sesudah pesanannya dibatalkan, Kak.`;
    const outcome = refund
      ? `Dananya, ${formatRupiah(refund.refunded_idr)}, ${refund.note ? "sedang" : "sudah"} dikembalikan. Kalau masih mau pesan, tulis saja di sini, ya.`
      : "Pemilik toko akan mengabari kelanjutannya di sini, ya.";
    return { calls: [plan([RETURN, TELL], 1, { failed: refund ? [] : [RETURN] }), call("send_customer_message", "Pelanggan perlu tahu nasib uangnya.", { text: `${late} ${outcome}` })] };
  }
  return { text: refund ? `Dana ${code} sebesar ${formatRupiah(refund.refunded_idr)} sudah diurus.` : `Dana ${code} belum dikembalikan. Pelanggan menunggu kabar darimu.` };
}
