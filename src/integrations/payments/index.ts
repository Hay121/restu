import { mockPayments } from "./mock.ts";
import type { PaymentProvider } from "./provider.ts";

export function paymentProvider(name: PaymentProvider["name"]): PaymentProvider {
  if (name === "mock") return mockPayments;
  throw new Error(`Penyedia pembayaran ${name} baru tersedia mulai M3. Pakai PAYMENT_PROVIDER=mock.`);
}
