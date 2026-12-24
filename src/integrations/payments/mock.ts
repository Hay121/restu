import { createHmac } from "node:crypto";
import { env } from "../../lib/env.ts";
import type { PaymentProvider } from "./provider.ts";

// Penyedia simulasi tidak punya server sendiri. Catatannya dititipkan di kolom payments.raw:
// { mock_status: "paid" } berarti "menurut penyedia, tagihan ini sudah dibayar".
export const mockPayments: PaymentProvider = {
  name: "mock",
  async createLink({ idemKey }) {
    const providerRef = `mock-${referenceFor(`bayar:${idemKey}`)}`;
    return { providerRef, url: `/bayar/${providerRef}` };
  },
  async getStatus({ raw }) {
    return raw.mock_status === "paid" ? "paid" : "pending";
  },
  async refund({ idemKey }) {
    return { refundRef: `mock-refund-${referenceFor(idemKey)}` };
  },
};

// Tetap untuk kunci yang sama, dan tidak bisa ditebak dari kuncinya.
const referenceFor = (key: string) => createHmac("sha256", env().SESSION_SECRET).update(key).digest("hex").slice(0, 32);
