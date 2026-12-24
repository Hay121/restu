export type PaymentState = "pending" | "paid" | "expired";

export type LinkRequest = {
  orderCode: string;
  amountIdr: number;
  expiresAt: Date;
  // Kunci yang sama selalu menghasilkan tautan yang sama, jadi percobaan ulang tidak membuat tagihan kedua.
  idemKey: string;
};

export type RefundRequest = {
  providerRef: string;
  amountIdr: number;
  // Sama seperti pada tautan: refund yang diulang dengan kunci yang sama tidak mengirim uang dua kali.
  idemKey: string;
};

export interface PaymentProvider {
  name: "xendit" | "mock";
  createLink(request: LinkRequest): Promise<{ providerRef: string; url: string }>;
  getStatus(payment: { providerRef: string; raw: Record<string, unknown> }): Promise<PaymentState>;
  refund(request: RefundRequest): Promise<{ refundRef: string }>;
}
