import { describe, expect, it } from "vitest";
import { eventNotice, parcelNotice } from "@/agent/runtime/notice";

const parcel = { courier: "jne", service: "reg", waybill: "JX-0011" };

describe("kabar tetap saat agennya gagal atau harus menunggu", () => {
  // Pelanggan tidak boleh membaca "sudah" sebelum penyedianya memastikan.
  it.each([
    ["succeeded", "Dananya sudah kami kembalikan."],
    ["pending", "Dananya sedang kami kembalikan."],
    ["failed", "Dananya belum berhasil kami kembalikan. Pemilik toko akan mengurusnya dan mengabari Kakak di sini."],
  ])("pembayaran yang terlambat dengan refund %s", (status, text) => {
    const notice = eventNotice("payment_event", { code: "KTH-1016", status: "cancelled", refund: { status } }, null);
    expect(notice).toBe(`Pembayaran untuk KTH-1016 masuk sesudah pesanannya dibatalkan, Kak. ${text}`);
  });

  it("pembayaran yang terlambat tanpa refund, pembayaran biasa, dan kurir yang diganti", () => {
    const order = { code: "KTH-1016", status: "paid" as const, refund: null };
    expect(eventNotice("payment_event", { ...order, status: "cancelled" }, null)).toContain("Pemilik toko akan mengabari kelanjutannya di sini.");
    expect(eventNotice("payment_event", order, null)).toBe("Pembayaran untuk KTH-1016 sudah kami terima, Kak. Pesanannya sedang disiapkan.");
    expect(eventNotice("payment_event", order, parcel)).toBe("Pembayaran untuk KTH-1016 sudah kami terima, Kak. Dikirim dengan kurir jne reg. Nomor resi: JX-0011");
    expect(eventNotice("shipment_event", order, parcel)).toBe("Kurir untuk KTH-1016 sudah kami ganti, Kak. Dikirim dengan kurir jne reg. Nomor resi: JX-0011");
    expect(eventNotice("shipment_event", order, null)).toBe("Pengiriman KTH-1016 sedang kami atur ulang, Kak. Nanti kami kabari lagi di sini.");
  });
});

it("perjalanan paket: hanya yang maju atau yang resinya baru terbit yang dikabarkan", () => {
  const notice = (status: string, hasMoved: boolean, change: object = {}) => parcelNotice("KTH-1016", { ...parcel, status, ...change }, { hasMoved });
  expect(notice("in_transit", true)).toBe("Paket KTH-1016 sudah dibawa kurir, Kak. Nomor resi: JX-0011");
  expect(notice("in_transit", true, { waybill: null })).toBe("Paket KTH-1016 sudah dibawa kurir, Kak.");
  expect(notice("delivered", true)).toBe("Paket KTH-1016 sudah sampai, Kak. Terima kasih sudah belanja di sini!");
  expect(notice("booked", false)).toBe("Nomor resi untuk KTH-1016 sudah ada, Kak. Dikirim dengan kurir jne reg. Nomor resi: JX-0011");
  expect(notice("booked", true)).toBeNull();
});
