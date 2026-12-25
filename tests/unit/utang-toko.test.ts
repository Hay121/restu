import { expect, it } from "vitest";
import { isOwed } from "@/domain/payments/bill";

const paid = { status: "paid" as const, refundedIdr: 0 };

// Yang harus diurus sampai tuntas sesudah pelanggan membayar. Selain ini, tidak ada run peristiwa yang perlu jalan.
it.each<[string, Parameters<typeof isOwed>[0], boolean]>([
  ["belum dibayar", { status: "awaiting_payment", payment: { status: "pending", refundedIdr: 0 }, shipment: null }, false],
  ["lunas, kurirnya belum dipesan", { status: "paid", payment: paid, shipment: null }, true],
  ["kurirnya dipesan, resinya belum dikabarkan", { status: "processing", payment: paid, shipment: { announcedAt: null } }, true],
  ["resinya sudah dikabarkan", { status: "processing", payment: paid, shipment: { announcedAt: new Date() } }, false],
  ["batal, uangnya masih di toko", { status: "cancelled", payment: paid, shipment: null }, true],
  ["batal, uangnya sudah dikembalikan sebagian atas keputusan pemilik", { status: "cancelled", payment: { ...paid, refundedIdr: 1 }, shipment: null }, false],
  ["batal sebelum dibayar", { status: "cancelled", payment: { status: "expired", refundedIdr: 0 }, shipment: null }, false],
  ["sudah sampai", { status: "delivered", payment: paid, shipment: { announcedAt: new Date() } }, false],
])("%s", (_name, order, expected) => expect(isOwed(order)).toBe(expected));
