export type PaymentState = "pending" | "paid" | "expired";

export type LinkRequest = {
  orderCode: string;
  amountIdr: number;
  expiresAt: Date;
  // Kunci yang sama selalu menghasilkan tautan yang sama, jadi percobaan ulang tidak membuat tagihan kedua.
  idemKey: string;
};

export interface PaymentProvider {
  name: "xendit" | "mock";
  createLink(request: LinkRequest): Promise<{ providerRef: string; url: string }>;
  getStatus(payment: { providerRef: string; raw: Record<string, unknown> }): Promise<PaymentState>;
}
