import { describe, expect, it } from "vitest";
import { followUpRule } from "@/agent/policy/rules";
import { awaitedOf, followUpTime } from "@/domain/orders/followup";

const wib = (text: string) => new Date(`${text}:00+07:00`);

describe("waktu tindak lanjut selalu di antara pukul 08.00 dan 20.00 WIB", () => {
  it.each([
    ["siang hari tidak digeser", "2026-12-25T10:30", 5, "2026-12-25T15:30"],
    ["tepat pukul 08.00 sudah boleh", "2026-12-25T07:00", 1, "2026-12-25T08:00"],
    ["satu menit sebelum tutup masih boleh", "2026-12-25T18:59", 1, "2026-12-25T19:59"],
    ["tepat pukul 20.00 menunggu besok pagi", "2026-12-25T19:00", 1, "2026-12-26T08:00"],
    ["larut malam menunggu besok pagi", "2026-12-25T21:15", 2, "2026-12-26T08:00"],
    ["dini hari menunggu pagi itu juga", "2026-12-25T23:00", 5, "2026-12-26T08:00"],
    ["lintas tahun", "2026-12-31T20:30", 24, "2027-01-02T08:00"],
  ])("%s", (_case, now, hours, due) => {
    expect(followUpTime(wib(now), hours)).toEqual(wib(due));
  });
});

it("yang ditunggu hanya pembayaran dan paket yang belum sampai", () => {
  const all = ["draft", "awaiting_payment", "paid", "processing", "shipped", "delivered", "cancelled", "refunded"] as const;
  expect(Object.fromEntries(all.map((status) => [status, awaitedOf(status)]))).toEqual({
    draft: null,
    awaiting_payment: "payment",
    paid: null,
    processing: "shipment",
    shipped: "shipment",
    delivered: null,
    cancelled: null,
    refunded: null,
  });
});

describe("aturan MND-JADWAL", () => {
  const rule = (change: object = {}) => followUpRule({ code: "KTH-1014", topic: "payment", waitingUntil: null, times: 0, ...change });
  it("boleh sampai jadwal ketiga", () => {
    expect(rule()).toEqual({ kind: "ALLOW", ruleId: "MND-JADWAL" });
    expect(rule({ times: 2 })).toMatchObject({ kind: "ALLOW" });
    expect(rule({ times: 3 })).toEqual({ kind: "DENY", ruleId: "MND-JADWAL", reason: "KTH-1014 sudah dijadwalkan 3 kali. Selanjutnya pemilik yang memutuskan." });
  });

  it("satu tiap kali, dan hanya bila ada yang ditunggu", () => {
    expect(rule({ waitingUntil: wib("2026-12-26T10:00") })).toMatchObject({ kind: "DENY", reason: "Tindak lanjut KTH-1014 sudah dijadwalkan 26 Des 2026, 10.00 WIB." });
    expect(rule({ topic: null })).toMatchObject({ kind: "DENY", reason: expect.stringContaining("tidak sedang menunggu") });
  });
});
