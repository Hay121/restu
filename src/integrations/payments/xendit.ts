import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "../../lib/env.ts";
import { ProviderError } from "../errors.ts";
import { callService, type Service } from "../http.ts";
import type { PaymentProvider, PaymentState } from "./provider.ts";

// Memakai Payment Session, pengganti Invoice yang sudah disebut lama oleh Xendit (docs/adr/0007-penyedia-luar.md).
const xendit: Service = {
  name: "xendit",
  baseUrl: "https://api.xendit.co",
  readKey: () => env().XENDIT_SECRET_KEY,
  // Kuncinya menjadi nama pengguna, dan kata sandinya kosong.
  authorization: (key) => `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
  meanings: {
    // Pembayarannya tidak bisa dikembalikan. Bisa datang dengan status 403, sama seperti kunci yang salah.
    REFUND_NOT_SUPPORTED: "rejected",
    PARTIAL_REFUND_NOT_SUPPORTED: "rejected",
    INELIGIBLE_TRANSACTION: "rejected",
    INELIGIBLE_TRANSACTION_STATUS: "rejected",
    // Saldo toko di Xendit kurang, atau kanalnya sedang terganggu.
    INSUFFICIENT_BALANCE: "unavailable",
    REFUND_TEMPORARILY_UNAVAILABLE: "unavailable",
    // Rujukannya sudah pernah dipakai, jadi permintaan yang dulu bisa saja sudah dikerjakan.
    DUPLICATE_ERROR: "uncertain",
  },
};

// Wajib di alamat /v3, dan tidak dipakai di /sessions.
const V3 = { "api-version": "2024-11-11" };

const SESSION_STATES = { ACTIVE: "pending", COMPLETED: "paid", EXPIRED: "expired", CANCELED: "expired" } as const;
const PAYMENT_STATES = { SUCCEEDED: "paid", PENDING: "pending", AUTHORIZED: "pending", FAILED: "expired", CANCELED: "expired", EXPIRED: "expired" } as const;
const REFUND_STATES = { PENDING: "pending", SUCCEEDED: "succeeded", FAILED: "failed" } as const;

const sessionAnswer = z.object({
  status: z.enum(["ACTIVE", "COMPLETED", "EXPIRED", "CANCELED"]),
  payment_id: z.string().nullish(), // Terisi sesudah dibayar.
});
const paymentAnswer = z.object({ status: z.enum(["AUTHORIZED", "CANCELED", "SUCCEEDED", "FAILED", "EXPIRED", "PENDING"]) });
const linkAnswer = z.object({ payment_session_id: z.string().min(1), payment_link_url: z.url({ protocol: /^https$/ }) });
const refundAnswer = z.object({ refund_id: z.string().min(1), reference_id: z.string(), status: z.enum(["PENDING", "SUCCEEDED", "FAILED"]) });
const refusedWith = <Code extends string>(code: Code) => z.object({ error_code: z.literal(code) });

// Panjang reference_id dibatasi 64 huruf, dan huruf yang boleh dipakai tidak disebut di dokumentasinya.
const referenceOf = (idemKey: string) => createHash("sha256").update(idemKey).digest("hex").slice(0, 40);

export const xenditPayments: PaymentProvider = {
  name: "xendit",
  recognizesRepeatedRefund: false,

  async createLink({ orderCode, amountIdr, expiresAt, idemKey }) {
    const create = (reference: string) =>
      callService(xendit, {
        method: "POST",
        path: "/sessions",
        effect: "repeatable", // Paling buruk terbentuk dua tagihan, tetapi tautan yang jawabannya hilang tidak dipegang siapa pun.
        body: {
          reference_id: reference,
          session_type: "PAY",
          mode: "PAYMENT_LINK",
          capture_method: "AUTOMATIC",
          amount: amountIdr,
          currency: "IDR",
          country: "ID",
          description: `Pesanan ${orderCode}`,
          expires_at: expiresAt.toISOString(),
          ...returnLinks(),
        },
        answer: z.union([linkAnswer, refusedWith("DUPLICATE_ERROR")]),
        expected: ["DUPLICATE_ERROR"],
      });

    // Tagihan dengan rujukan ini sudah ada, dan Xendit tidak menyediakan cara mencarinya. Jadi dibuat satu lagi.
    let made = await create(referenceOf(idemKey));
    if ("error_code" in made) made = await create(`${referenceOf(idemKey)}-${randomUUID().slice(0, 8)}`);
    if ("error_code" in made) throw new ProviderError(xendit.name, "unavailable", made.error_code);
    return { providerRef: made.payment_session_id, url: made.payment_link_url };
  },

  async getStatus({ providerRef }) {
    return readState(await readSession(providerRef));
  },

  async close({ providerRef }) {
    const answer = await callService(xendit, {
      method: "POST",
      path: `${sessionPath(providerRef)}/cancel`,
      effect: "repeatable",
      answer: z.union([sessionAnswer, refusedWith("INVALID_SESSION_STATUS")]),
      expected: ["INVALID_SESSION_STATUS"],
    });
    // Hanya sesi yang masih terbuka yang bisa dibatalkan. Bila ditolak, tanyakan sudah jadi apa.
    const state = await readState("status" in answer ? answer : await readSession(providerRef));
    if (state === "pending") throw new ProviderError(xendit.name, "unavailable", "STILL_OPEN");
    return state === "paid" ? "paid" : "closed";
  },

  async refund({ providerRef, amountIdr, idemKey }) {
    const { payment_id: paymentId } = await readSession(providerRef);
    if (!paymentId) throw new ProviderError(xendit.name, "rejected", "NOT_PAID");

    const reference = referenceOf(idemKey);
    try {
      const made = await callService(xendit, {
        method: "POST",
        path: "/v3/refunds",
        effect: "once",
        headers: V3,
        body: { reference_id: reference, payment_id: paymentId, amount: amountIdr, reason: "REQUESTED_BY_CUSTOMER" },
        answer: refundAnswer,
      });
      return resultOf(made);
    } catch (error) {
      if (!(error instanceof ProviderError) || error.kind !== "uncertain") throw error;
      const made = await findRefund(paymentId, reference);
      if (!made) throw error;
      return resultOf(made);
    }
  },

  async getRefund(refundRef) {
    const path = `/v3/refunds/${encodeURIComponent(refundRef)}`;
    const { status } = await callService(xendit, { method: "GET", path, effect: "read", headers: V3, answer: refundAnswer });
    return REFUND_STATES[status];
  },
};

const sessionPath = (providerRef: string) => `/sessions/${encodeURIComponent(providerRef)}`;
const readSession = (providerRef: string) => callService(xendit, { method: "GET", path: sessionPath(providerRef), effect: "read", answer: sessionAnswer });

// Sesi yang tertutup tepat saat pembelinya membayar tidak dijelaskan di dokumentasi Xendit. Adanya payment_id belum
// membuktikan uangnya masuk (INV-05), jadi yang ditanya pembayarannya sendiri.
async function readState({ status, payment_id: paymentId }: z.output<typeof sessionAnswer>): Promise<PaymentState> {
  const state = SESSION_STATES[status];
  if (state !== "expired" || !paymentId) return state;
  const path = `/v3/payments/${encodeURIComponent(paymentId)}`;
  const payment = await callService(xendit, { method: "GET", path, effect: "read", headers: V3, answer: paymentAnswer });
  return PAYMENT_STATES[payment.status];
}

const resultOf = ({ refund_id, status }: z.output<typeof refundAnswer>) => ({ refundRef: refund_id, status: REFUND_STATES[status] });

// Mencari refund yang jawabannya hilang. Hanya yang ditemukan yang berarti: tidak ada di daftar, atau daftarnya tidak
// terbaca, bukan bukti bahwa uangnya tidak keluar.
async function findRefund(paymentId: string, reference: string) {
  const path = `/v3/refunds?${new URLSearchParams({ payment_id: paymentId })}`;
  const refunds = await callService(xendit, { method: "GET", path, effect: "read", headers: V3, answer: z.array(refundAnswer) }).catch(() => []);
  return refunds.find(({ reference_id }) => reference_id === reference);
}

// Xendit hanya menerima tautan kembali yang https, jadi di localhost tidak dikirim.
function returnLinks() {
  const page = new URL("/demo", env().APP_URL);
  return page.protocol === "https:" ? { success_return_url: page.href, cancel_return_url: page.href } : {};
}
