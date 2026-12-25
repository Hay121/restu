import { describe, expect, it } from "vitest";
import type { CustomerProfile, CustomerRow } from "@/domain/customers/list";
import { CustomerList } from "@/ui/console/customer-list";
import { CustomerNote } from "@/ui/console/customer-note";
import { OrderRows } from "@/ui/console/order-rows";
import { markupOf, textOf } from "./stage-view";

const now = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB

describe("daftar pelanggan", () => {
  const row: CustomerRow = { id: "dimas", name: "Dimas Aryo", isBlocked: false, orderCount: 4, totalSpentIdr: 918_500, lastOrderAt: new Date("2026-12-22T19:02:00Z") };
  const list = (change: Partial<CustomerRow> = {}) => markupOf(CustomerList, { customers: [{ ...row, ...change }], now });

  it("menyebut belanja dan pesanan terakhirnya, menuju profilnya", () => {
    expect(textOf(list()).trim()).toBe("Dimas Aryo Rp918.500 4 pesanan, terakhir 60 jam lalu");
    expect(list()).toContain('href="/pelanggan/dimas"');
  });

  it("yang belum pernah memesan dan yang diblokir langsung terlihat", () => {
    expect(textOf(list({ orderCount: 0, totalSpentIdr: 0, lastOrderAt: null }))).toContain("Rp0 Belum pernah memesan");
    expect(textOf(list())).not.toContain("Diblokir");
    expect(textOf(list({ isBlocked: true }))).toContain("Dimas Aryo Diblokir Rp918.500");
  });
});

describe("profil pelanggan", () => {
  const customer: CustomerProfile = {
    id: "dimas", name: "Dimas Aryo", phone: "0812-0000-0102", address: { street: "Jl. Contoh No. 12", city: "Dramaga, Bogor", postalCode: "16680" },
    isBlocked: false, orderCount: 4, totalSpentIdr: 918_500, conversationId: "c1", orders: [],
  };
  const note = (change: Partial<CustomerProfile> = {}) => textOf(markupOf(CustomerNote, { customer: { ...customer, ...change } }));

  it("menyebut kontak dan belanjanya", () => {
    expect(note()).toMatch(/Telepon 0812-0000-0102 Alamat Jl\. Contoh No\. 12, Dramaga, Bogor 16680 .*Pesanan 4 .*Total belanja Rp918\.500/);
    expect(note({ address: null })).toContain("Alamat belum ada");
  });

  it("riwayat pesanannya tidak mengulang namanya di tiap baris", () => {
    const orders = [{ code: "KTH-1010", status: "shipped" as const, totalIdr: 369_000, createdAt: new Date("2026-12-22T19:02:00Z"), customerName: "Dimas Aryo", goods: "2 Halimun" }];
    expect(textOf(markupOf(OrderRows, { orders, now }))).toContain("KTH-1010 Dimas Aryo");
    expect(textOf(markupOf(OrderRows, { orders, now, isOneCustomer: true }))).toMatch(/KTH-1010 Rp369\.000 2 Halimun/);
  });
});
