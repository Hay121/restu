import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "@/integrations/errors";
import { xenditPayments } from "@/integrations/payments/xendit";
import { answerWith, networkError, timeout, type Reply } from "./penyedia-tiruan";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
vi.stubEnv("XENDIT_SECRET_KEY", "xnd_development_uji");

// Kunci sebagai nama pengguna, kata sandi kosong.
const authorization = "Basic eG5kX2RldmVsb3BtZW50X3VqaTo=";
const failure = (kind: string, code: string) => expect.objectContaining({ provider: "xendit", kind, code });
const bill = { providerRef: "ps-661f87c614802d6c402cd82d", raw: {} };
const session = (status: string, payment_id: string | null = null): Reply => [200, { payment_session_id: bill.providerRef, status, payment_id }];

describe("membuat tautan bayar", () => {
  const request = { orderCode: "KTH-1012", amountIdr: 185_000, expiresAt: new Date("2026-12-29T03:00:00Z"), idemKey: "7c0a5a52-9d0f-4a53-a52a-0c0a0b6c1d2e:185000" };
  const link = "https://dev.xen.to/AbCd1234";
  const created: Reply = [201, { payment_session_id: "ps-baru", payment_link_url: link, status: "ACTIVE", payment_id: null }];
  const duplicate: Reply = [409, { error_code: "DUPLICATE_ERROR", message: "Reference sudah dipakai" }];
  const reference = (idemKey: string) => {
    const sent = answerWith(created);
    return xenditPayments.createLink({ ...request, idemKey }).then(() => (sent[0]?.body as { reference_id: string }).reference_id);
  };

  it("mengirim jumlah, masa berlaku, dan tautan kembali, tanpa data pelanggan", async () => {
    const sent = answerWith(created);
    expect(await xenditPayments.createLink(request)).toEqual({ providerRef: "ps-baru", url: link });
    expect(sent).toEqual([
      {
        method: "POST",
        url: "https://api.xendit.co/sessions",
        headers: { accept: "application/json", authorization, "content-type": "application/json" },
        body: {
          reference_id: expect.stringMatching(/^[a-z0-9]{40}$/),
          session_type: "PAY",
          mode: "PAYMENT_LINK",
          capture_method: "AUTOMATIC",
          amount: 185_000,
          currency: "IDR",
          country: "ID",
          description: "Pesanan KTH-1012",
          expires_at: "2026-12-29T03:00:00.000Z",
          success_return_url: "https://restu.example.com/demo",
          cancel_return_url: "https://restu.example.com/demo",
        },
      },
    ]);
  });

  it("rujukannya tetap untuk kunci yang sama, dan berbeda untuk kunci lain", async () => {
    expect(await reference(request.idemKey)).toBe(await reference(request.idemKey));
    expect(await reference(request.idemKey)).not.toBe(await reference(`${request.idemKey}0`));
  });

  // Sesi lama tidak bisa dicari di Xendit, tetapi tautannya juga belum pernah sampai ke siapa pun.
  it("rujukan yang sudah dipakai: tagihan lain dibuat dengan rujukan baru", async () => {
    const attempt = async () => {
      const sent = answerWith(duplicate, created);
      expect(await xenditPayments.createLink(request)).toEqual({ providerRef: "ps-baru", url: link });
      return sent.map(({ body }) => body as { reference_id: string });
    };
    const [first, second] = await attempt();
    expect(second).toEqual({ ...first, reference_id: expect.stringMatching(new RegExp(`^${first?.reference_id}-[a-z0-9]{8}$`)) });
    expect(second?.reference_id.length).toBeLessThanOrEqual(64);
    expect((await attempt())[1]).not.toEqual(second); // Kalau sama, percobaan berikutnya bentrok lagi.
  });

  it("rujukan baru pun ditolak: berhenti, bukan mencoba terus", async () => {
    const sent = answerWith(duplicate, duplicate);
    await expect(xenditPayments.createLink(request)).rejects.toEqual(failure("unavailable", "DUPLICATE_ERROR"));
    expect(sent).toHaveLength(2);
  });

  it("diulang bila tidak terjawab, karena tautan yang hilang tidak dipegang siapa pun", async () => {
    const sent = answerWith(timeout(), created);
    expect(await xenditPayments.createLink(request)).toMatchObject({ url: link });
    expect(sent[1]).toEqual(sent[0]);
  });

  it.each(["http://dev.xen.to/AbCd1234", "javascript:alert(1)", "", undefined])("tautan yang tidak aman tidak dikirim ke pelanggan: %s", async (url) => {
    answerWith([201, { payment_session_id: "ps-baru", payment_link_url: url }]);
    await expect(xenditPayments.createLink(request)).rejects.toEqual(failure("uncertain", "UNREADABLE_ANSWER"));
  });

  it("di localhost tidak membawa tautan kembali, karena Xendit hanya menerima https", async () => {
    vi.resetModules();
    vi.stubEnv("APP_URL", "http://localhost:3000");
    const { xenditPayments: local } = await import("@/integrations/payments/xendit");
    const sent = answerWith(created);
    await local.createLink(request);
    expect(sent[0]?.body).not.toHaveProperty("success_return_url");
    expect(sent[0]?.body).not.toHaveProperty("cancel_return_url");
  });
});

describe("menanyakan status", () => {
  it.each([
    ["ACTIVE", "pending"],
    ["COMPLETED", "paid"],
    ["EXPIRED", "expired"],
    ["CANCELED", "expired"],
  ])("%s berarti %s", async (status, state) => {
    const sent = answerWith(session(status));
    expect(await xenditPayments.getStatus(bill)).toBe(state);
    expect(sent).toEqual([{ method: "GET", url: `https://api.xendit.co/sessions/${bill.providerRef}`, headers: { accept: "application/json", authorization }, body: undefined }]);
  });

  // Sesi yang tertutup tetapi punya payment_id tidak dijelaskan di dokumentasinya. Nomornya belum membuktikan uangnya masuk
  // (INV-05), jadi yang ditanya pembayarannya sendiri.
  describe.each(["EXPIRED", "CANCELED"])("sesi %s yang punya pembayaran", (closed) => {
    it.each([
      ["SUCCEEDED", "paid"],
      ["PENDING", "pending"],
      ["AUTHORIZED", "pending"],
      ["FAILED", "expired"],
      ["CANCELED", "expired"],
      ["EXPIRED", "expired"],
    ])("pembayarannya %s: %s", async (status, state) => {
      const sent = answerWith(session(closed, "py-1/2"), [200, { payment_id: "py-1/2", status }]);
      expect(await xenditPayments.getStatus(bill)).toBe(state);
      expect(sent[1]).toMatchObject({ method: "GET", url: "https://api.xendit.co/v3/payments/py-1%2F2", headers: { "api-version": "2024-11-11" } });
    });

    it("ditutup: yang sudah masuk disebut lunas, yang belum pasti tidak disebut tertutup", async () => {
      const refused: Reply = [409, { error_code: "INVALID_SESSION_STATUS" }];
      answerWith(refused, session(closed, "py-1"), [200, { status: "SUCCEEDED" }]);
      expect(await xenditPayments.close(bill)).toBe("paid");
      answerWith(refused, session(closed, "py-1"), [200, { status: "PENDING" }]);
      await expect(xenditPayments.close(bill)).rejects.toEqual(failure("unavailable", "STILL_OPEN"));
    });
  });

  it.each(["ACTIVE", "COMPLETED"])("sesi %s sudah jelas, jadi pembayarannya tidak ditanyakan lagi", async (status) => {
    const sent = answerWith(session(status, "py-1"));
    await xenditPayments.getStatus(bill);
    expect(sent).toHaveLength(1);
  });

  it("status yang tidak dikenal tidak ditebak", async () => {
    answerWith(session("REVIEWING"));
    await expect(xenditPayments.getStatus(bill)).rejects.toEqual(failure("unavailable", "UNREADABLE_ANSWER"));
  });

  it("rujukan tidak bisa membelokkan alamat permintaannya", async () => {
    const sent = answerWith(session("ACTIVE"));
    await xenditPayments.getStatus({ ...bill, providerRef: "../v3/refunds?x=1" });
    expect(sent[0]?.url).toBe("https://api.xendit.co/sessions/..%2Fv3%2Frefunds%3Fx%3D1");
  });
});

describe("menutup tagihan", () => {
  const refused: Reply = [422, { error_code: "INVALID_SESSION_STATUS", message: "Session status is COMPLETED, expecting ACTIVE" }];

  it("membatalkan sesinya", async () => {
    const sent = answerWith(session("CANCELED"));
    expect(await xenditPayments.close(bill)).toBe("closed");
    expect(sent).toEqual([{ method: "POST", url: `https://api.xendit.co/sessions/${bill.providerRef}/cancel`, headers: { accept: "application/json", authorization }, body: undefined }]);
  });

  it.each([
    ["COMPLETED", "paid"],
    ["EXPIRED", "closed"],
    ["CANCELED", "closed"],
  ])("ditolak karena sudah %s: %s", async (status, result) => {
    const sent = answerWith(refused, session(status));
    expect(await xenditPayments.close(bill)).toBe(result);
    expect(sent.map(({ method }) => method)).toEqual(["POST", "GET"]);
  });

  // Menyebutnya tertutup membuat pelanggan bisa membayar pesanan yang sudah diganti.
  it("ditolak padahal masih bisa dibayar: tidak dilaporkan tertutup", async () => {
    answerWith(refused, session("ACTIVE"));
    await expect(xenditPayments.close(bill)).rejects.toEqual(failure("unavailable", "STILL_OPEN"));
  });

  it("jawaban yang hilang ditanyakan lagi: sudah tertutup oleh percobaan pertama", async () => {
    answerWith(timeout(), refused, session("CANCELED"));
    expect(await xenditPayments.close(bill)).toBe("closed");
  });
});

describe("mengembalikan dana", () => {
  const request = { providerRef: bill.providerRef, amountIdr: 85_000, idemKey: "refund:7c0a5a52-9d0f-4a53-a52a-0c0a0b6c1d2e" };
  const paid = session("COMPLETED", "py-1402feb0-bb79-47ae");
  const versioned = { accept: "application/json", authorization, "api-version": "2024-11-11" };
  const refund = (status: string, reference_id = "lain") => ({ refund_id: "rfd-1", reference_id, status });
  const attempt = async (...replies: Reply[]) => {
    const sent = answerWith(paid, ...replies);
    const result = await xenditPayments.refund(request).catch((error: unknown) => error);
    return { sent, result };
  };

  it.each([
    ["SUCCEEDED", "succeeded"],
    ["PENDING", "pending"], // Sebagian kanal baru memastikan beberapa saat kemudian.
    ["FAILED", "failed"],
  ])("memakai payment_id dari sesinya, dan %s berarti %s", async (status, state) => {
    const { sent, result } = await attempt([200, refund(status)]);
    expect(result).toEqual({ refundRef: "rfd-1", status: state });
    expect(sent).toEqual([
      { method: "GET", url: `https://api.xendit.co/sessions/${bill.providerRef}`, headers: { accept: "application/json", authorization }, body: undefined },
      {
        method: "POST",
        url: "https://api.xendit.co/v3/refunds",
        headers: { ...versioned, "content-type": "application/json" },
        body: { reference_id: expect.stringMatching(/^[a-z0-9]{40}$/), payment_id: "py-1402feb0-bb79-47ae", amount: 85_000, reason: "REQUESTED_BY_CUSTOMER" },
      },
    ]);
  });

  it("tidak dikirim untuk tagihan yang belum dibayar, atau yang statusnya tidak terbaca", async () => {
    const unpaid = answerWith(session("ACTIVE"));
    await expect(xenditPayments.refund(request)).rejects.toEqual(failure("rejected", "NOT_PAID"));
    expect(unpaid).toHaveLength(1);

    const down = answerWith([500, {}], [500, {}], [500, {}]);
    await expect(xenditPayments.refund(request)).rejects.toEqual(failure("unavailable", "HTTP_500"));
    expect(down.every(({ method }) => method === "GET")).toBe(true);
  });

  // Sebagian penolakan ini datang dengan status 403, sama seperti kunci yang salah.
  it.each([
    [400, "REFUND_NOT_SUPPORTED"],
    [403, "REFUND_NOT_SUPPORTED"],
    [403, "PARTIAL_REFUND_NOT_SUPPORTED"],
    [403, "INELIGIBLE_TRANSACTION"],
    [403, "INELIGIBLE_TRANSACTION_STATUS"],
    [400, "REFUND_AMOUNT_EXCEEDED"],
  ])("%i %s dilaporkan sebagai ditolak", async (status, code) => {
    const { sent, result } = await attempt([status, { error_code: code }]);
    expect(result).toEqual(failure("rejected", code));
    expect(sent).toHaveLength(2);
  });

  it.each([
    [400, "INSUFFICIENT_BALANCE"],
    [400, "REFUND_TEMPORARILY_UNAVAILABLE"],
    [401, "INVALID_API_KEY"],
  ])("%i %s berarti belum dikerjakan, jadi boleh dicoba lagi nanti", async (status, code) => {
    expect((await attempt([status, { error_code: code }])).result).toEqual(failure("unavailable", code));
  });

  describe("tidak terjawab", () => {
    const reference = async () => ((await attempt([200, refund("SUCCEEDED")])).sent[1]?.body as { reference_id: string }).reference_id;

    it.each<[string, Reply]>([
      ["habis waktu", timeout()],
      ["galat 500", [500, { error_code: "SERVER_ERROR" }]],
      ["rujukannya sudah pernah dipakai", [409, { error_code: "DUPLICATE_ERROR" }]],
    ])("%s: dicari di daftar refund pembayaran itu, tidak dikirim lagi", async (_case, reply) => {
      const { sent, result } = await attempt(reply, [200, [refund("FAILED"), { ...refund("PENDING", await reference()), refund_id: "rfd-2" }]]);
      expect(result).toEqual({ refundRef: "rfd-2", status: "pending" });
      expect(sent.filter(({ method }) => method === "POST")).toHaveLength(1);
      expect(sent[2]).toEqual({ method: "GET", url: "https://api.xendit.co/v3/refunds?payment_id=py-1402feb0-bb79-47ae", headers: versioned, body: undefined });
    });

    // Tidak ada di daftar bukan bukti uangnya tidak keluar.
    it.each<[string, Reply]>([
      ["tidak ditemukan", [200, [refund("SUCCEEDED")]]],
      ["daftarnya kosong", [200, []]],
      ["daftarnya tidak bisa dibaca", [404, { error_code: "DATA_NOT_FOUND" }]],
      ["Xendit tidak bisa dihubungi", networkError("ECONNREFUSED")],
    ])("%s: tetap belum pasti", async (_case, list) => {
      const { sent, result } = await attempt(timeout(), list, list, list);
      expect(result).toEqual(failure("uncertain", "TIMEOUT"));
      expect(sent.filter(({ method }) => method === "POST")).toHaveLength(1);
    });
  });

  it("menanyakan kabar refund yang belum pasti", async () => {
    const sent = answerWith([200, refund("PENDING")], [200, refund("SUCCEEDED")], [200, refund("FAILED")]);
    expect([await xenditPayments.getRefund("rfd-1"), await xenditPayments.getRefund("rfd-1"), await xenditPayments.getRefund("rfd-1")]).toEqual(["pending", "succeeded", "failed"]);
    expect(sent[0]).toEqual({ method: "GET", url: "https://api.xendit.co/v3/refunds/rfd-1", headers: versioned, body: undefined });
  });

  it("pengulangan dijaga pemanggilnya, karena Xendit tidak menjanjikan apa pun soal itu", () => {
    expect(xenditPayments.recognizesRepeatedRefund).toBe(false);
  });
});

it("kunci tidak pernah ikut di galatnya", async () => {
  answerWith([401, { error_code: "INVALID_API_KEY", message: "xnd_development_uji salah" }]);
  const error = await xenditPayments.getStatus(bill).catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(ProviderError);
  expect(inspect(error, { showHidden: true, depth: 9 })).not.toMatch(/xnd_development|eG5kX2/);
});
