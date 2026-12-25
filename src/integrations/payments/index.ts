import { env } from "../../lib/env.ts";
import { withFallback } from "../fallback.ts";
import { mockPayments } from "./mock.ts";
import type { LinkRequest, PaymentProvider } from "./provider.ts";
import { xenditPayments } from "./xendit.ts";

const PROVIDERS: Record<PaymentProvider["name"], PaymentProvider> = { xendit: xenditPayments, mock: mockPayments };

// Nama penyedianya tersimpan bersama tagihannya, jadi tagihan lama selalu ditanyakan ke yang menerbitkannya. Begitu juga
// refund-nya: bila diganti simulasi, toko mencatat uangnya sudah kembali padahal tidak pernah bergerak.
export const paymentProvider = (name: PaymentProvider["name"]) => PROVIDERS[name];

// Tautan yang telanjur dibuat tetapi jawabannya hilang belum pernah dikirim ke siapa pun, jadi apa pun kegagalannya boleh
// pindah ke simulasi.
export const createLink = (request: LinkRequest) =>
  withFallback({ chosen: paymentProvider(env().PAYMENT_PROVIDER), simulation: mockPayments, when: ["unavailable", "rejected", "uncertain"] }, (provider) =>
    provider.createLink(request),
  );
