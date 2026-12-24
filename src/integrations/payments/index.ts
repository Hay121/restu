import { env } from "../../lib/env.ts";
import { withFallback } from "../fallback.ts";
import { mockPayments } from "./mock.ts";
import type { LinkRequest, PaymentProvider } from "./provider.ts";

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
