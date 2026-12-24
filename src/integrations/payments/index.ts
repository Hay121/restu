import { env } from "../../lib/env.ts";
import { withFallback } from "../fallback.ts";
import { mockPayments } from "./mock.ts";
import type { LinkRequest, PaymentProvider, RefundRequest } from "./provider.ts";

// Nama penyedianya tersimpan bersama tagihannya, jadi tagihan lama selalu ditanyakan ke yang menerbitkannya.
export function paymentProvider(name: PaymentProvider["name"]): PaymentProvider {
  if (name === "mock") return mockPayments;
  throw new Error(`Penyedia pembayaran ${name} baru tersedia mulai M3. Pakai PAYMENT_PROVIDER=mock.`);
}

// Tautan yang telanjur dibuat tetapi jawabannya hilang belum pernah dikirim ke siapa pun, jadi apa pun kegagalannya boleh
// pindah ke simulasi.
export const createLink = (request: LinkRequest) =>
  withFallback({ chosen: paymentProvider(env().PAYMENT_PROVIDER), simulation: mockPayments, when: ["unavailable", "rejected", "uncertain"] }, (provider) =>
    provider.createLink(request),
  );

// Penyedia juga bisa menolak, misalnya karena cara bayarnya tidak mendukung refund. Yang belum pasti tidak dipindahkan ke
// simulasi: uangnya mungkin sudah keluar.
export const refundPayment = (name: PaymentProvider["name"], request: RefundRequest) =>
  withFallback({ chosen: paymentProvider(name), simulation: mockPayments, when: ["unavailable", "rejected"] }, (provider) => provider.refund(request));
