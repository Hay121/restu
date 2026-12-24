export type PaymentState = "pending" | "paid" | "expired";
export type RefundState = "pending" | "succeeded" | "failed";

// raw: catatan penyedia yang tersimpan bersama tagihannya (payments.raw).
export type Bill = { providerRef: string; raw: Record<string, unknown> };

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
  // Satu kunci berarti satu pengembalian dana, berapa kali pun permintaannya diulang.
  idemKey: string;
};

export interface PaymentProvider {
  name: "xendit" | "mock";
  createLink(request: LinkRequest): Promise<{ providerRef: string; url: string }>;
  getStatus(bill: Bill): Promise<PaymentState>;
  // Menutup tagihan yang akan diganti atau sudah lewat waktu, supaya tautan lamanya tidak bisa dibayar lagi.
  // "paid" berarti pelanggannya lebih dulu membayar, jadi tagihannya tidak boleh diganti.
  close(bill: Bill): Promise<"closed" | "paid">;
  refund(request: RefundRequest): Promise<{ refundRef: string; status: RefundState }>;
  getRefund(refundRef: string): Promise<RefundState>;
  // Apakah penyedianya sendiri mengenali refund yang diulang dengan idemKey yang sama. Bila tidak, pemanggilnya yang menjaga.
  recognizesRepeatedRefund: boolean;
}
