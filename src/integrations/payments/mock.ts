import { referenceFor } from "../simulation.ts";
import type { Bill, PaymentProvider } from "./provider.ts";

// Penyedia simulasi tidak punya server sendiri. Catatannya dititipkan di kolom payments.raw:
// { mock_status: "paid" } berarti "menurut penyedia, tagihan ini sudah dibayar".
const isPaid = ({ raw }: Bill) => raw.mock_status === "paid";

export const mockPayments: PaymentProvider = {
  name: "mock",
  recognizesRepeatedRefund: true,
  async createLink({ idemKey }) {
    const providerRef = `mock-${referenceFor(`bayar:${idemKey}`)}`;
    return { providerRef, url: `/bayar/${providerRef}` };
  },
  async getStatus(bill) {
    return isPaid(bill) ? "paid" : "pending";
  },
  async close(bill) {
    return isPaid(bill) ? "paid" : "closed"; // Halaman bayarnya membaca status di toko, jadi tidak ada yang perlu dicatat.
  },
  async refund({ idemKey }) {
    return { refundRef: `mock-refund-${referenceFor(idemKey)}`, status: "succeeded" };
  },
  async getRefund() {
    return "succeeded";
  },
};
