import { createHmac } from "node:crypto";
import { env } from "../../lib/env.ts";
import type { PaymentProvider } from "./provider.ts";

// Penyedia simulasi tidak punya server sendiri. Catatannya dititipkan di kolom payments.raw:
// { mock_status: "paid" } berarti "menurut penyedia, tagihan ini sudah dibayar".
export const mockPayments: PaymentProvider = {
  name: "mock",
  async createLink({ idemKey }) {
    const secretPart = createHmac("sha256", env().SESSION_SECRET).update(`bayar:${idemKey}`).digest("hex").slice(0, 32);
    const providerRef = `mock-${secretPart}`;
    return { providerRef, url: `/bayar/${providerRef}` };
  },
  async getStatus({ raw }) {
    return raw.mock_status === "paid" ? "paid" : "pending";
  },
};
