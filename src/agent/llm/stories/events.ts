import { formatRupiah } from "../../../lib/money.ts";
import type { ScriptedTurn } from "../fake.ts";
import { call, plan, type Progress } from "./story.ts";

// Naskah untuk yang dimulai oleh kejadian, bukan oleh pesan pelanggan: pembayaran masuk, dan kurir yang batal.
export type EventOrder = { trigger: string; code: string; status: string; hasCourier: boolean };

export const continueEvent = (progress: Progress, order: EventOrder) => (order.status === "cancelled" ? returnMoney(progress, order) : sendParcel(progress, order));

const CHECK = "Pastikan pembayarannya";
const BOOK = "Pesan kurir";
const TELL = "Kabari pelanggan";

// Skenario 3: sesudah lunas, kurirnya dipesan dan pelanggan menerima nomor resinya. Bila kurirnya batal, dicarikan gantinya.
function sendParcel({ last, failed, isReplied, isPlanDone }: Progress, { trigger, code, hasCourier }: EventOrder): ScriptedTurn {
  const isReplacing = trigger === "shipment_event";
  const steps = isReplacing ? [BOOK, TELL] : [CHECK, BOOK, TELL];
  const booking = last<{ courier: string; service: string }>("book_courier");
  const isBooked = hasCourier || booking !== undefined;

  if (!isReplacing && !last("check_payment_status") && !failed.includes("check_payment_status")) {
    return { calls: [plan(steps, 0), call("check_payment_status", "Pembayarannya dipastikan dulu ke penyedianya.", { order_code: code })] };
  }
  if (!isBooked && !failed.includes("book_courier")) {
    const why = isReplacing ? "Kurir sebelumnya batal, jadi dicarikan gantinya." : "Pesanannya sudah lunas, jadi kurirnya bisa dipesan.";
    return { calls: [plan(steps, steps.indexOf(BOOK)), call("book_courier", why, { order_code: code })] };
  }
  if (!isBooked && !last("ask_owner") && !failed.includes("ask_owner")) {
    const question = { question: `Kurir untuk ${code} belum bisa dipesan. Mau bagaimana?`, options: ["Kupesan sendiri", "Kucoba lagi nanti"] };
    return { calls: [call("ask_owner", "Kurirnya belum bisa dipesan, jadi kelanjutannya ditentukan pemilik.", question)] };
  }
  const outcome = { failed: isBooked ? [] : [BOOK] };
  if (!isReplied) {
    const text = isReplacing ? `Kak, kurir untuk ${code} batal mengantar.` : `Makasih, Kak! Pembayaran ${code} sudah kami terima.`;
    const message = isBooked
      ? { text: `${text} ${isReplacing ? "Sudah kami ganti dengan yang baru, ya." : "Paketnya sedang kami siapkan, ya."}`, tracking_for: code }
      : { text: `${text} Pengirimannya sedang diatur pemilik toko. Nanti kami kabari di sini, ya.` };
    return { calls: [plan(steps, steps.indexOf(TELL), outcome), call("send_customer_message", "Pelanggan menunggu kabar pesanannya.", message)] };
  }
  if (!isPlanDone) return { calls: [plan(steps, steps.length, outcome)] };
  if (!isBooked) return { text: `${code} sudah lunas, tetapi kurirnya belum bisa dipesan. Pelanggan tahu pengirimannya masih diatur.` };
  const how = booking ? ` dengan ${booking.courier} ${booking.service}` : "";
  return { text: `Kurir ${code} sudah dipesan${how}, dan pelanggan sudah menerima nomor resinya.` };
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
      ? `Dananya, ${formatRupiah(refund.refunded_idr)}, ${refund.note ? "sedang" : "sudah"} kami kembalikan. Kalau masih mau pesan, tulis saja di sini, ya.`
      : "Pemilik toko akan mengabari kelanjutannya di sini, ya.";
    return { calls: [plan([RETURN, TELL], 1, { failed: refund ? [] : [RETURN] }), call("send_customer_message", "Pelanggan perlu tahu nasib uangnya.", { text: `${late} ${outcome}` })] };
  }
  return { text: refund ? `Dana ${code} sebesar ${formatRupiah(refund.refunded_idr)} sudah diurus.` : `Dana ${code} belum dikembalikan. Pelanggan menunggu kabar darimu.` };
}
