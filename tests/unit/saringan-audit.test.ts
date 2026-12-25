import { describe, expect, it } from "vitest";
import { auditAddress, readAuditQuery } from "@/domain/audit/filter";

const NONE = { actor: null, action: null, from: null, until: null, before: null };

describe("saringan audit dari alamatnya", () => {
  it("membaca semua isian yang benar", () => {
    expect(readAuditQuery({ pelaku: "agent", aksi: "order.billed", dari: "2026-12-24", sampai: "2026-12-25", sebelum: "31" })).toEqual({
      actor: "agent", action: "order.billed", from: "2026-12-24", until: "2026-12-25", before: 31,
    });
  });

  it.each<[string, Record<string, string | string[] | undefined>]>([
    ["kosong", {}],
    ["formulir yang tidak diisi", { pelaku: "", aksi: "", dari: "", sampai: "" }],
    ["pelaku dan aksi karangan", { pelaku: "admin", aksi: "' or 1=1" }],
    ["tanggal yang tidak ada", { dari: "2026-02-30", sampai: "kemarin" }],
    ["nomor yang bukan nomor", { sebelum: "0" }],
    ["nomor karangan", { sebelum: "1e30" }],
    ["isian yang dikirim dua kali", { pelaku: ["agent", "owner"], sebelum: ["3", "4"], dari: ["2026-12-24", "2026-12-25"] }],
  ])("mengabaikan yang tidak terbaca: %s", (_name, params) => {
    expect(readAuditQuery(params)).toEqual(NONE);
  });

  it("alamatnya hanya memuat yang diisi, dan terbaca kembali sama", () => {
    expect(auditAddress("/audit", NONE)).toBe("/audit");
    const query = { ...NONE, action: "order.billed" as const, until: "2026-12-25", before: 31 };
    const address = auditAddress("/audit", query);
    expect(address).toBe("/audit?aksi=order.billed&sampai=2026-12-25&sebelum=31");
    expect(readAuditQuery(Object.fromEntries(new URL(address, "https://restu.example.com").searchParams))).toEqual(query);
  });
});
