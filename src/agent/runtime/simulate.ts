import { withTenant } from "../../db/tenant.ts";
import { BusinessError } from "../../domain/errors.ts";
import { bringFollowUpForward } from "../../domain/orders/followup.ts";
import { findSimulatedBillOf, paySimulatedBill } from "../../domain/payments/simulate.ts";
import { moveSimulatedParcel } from "../../domain/shipping/simulate.ts";
import { startDueFollowups } from "./events.ts";
import { receiveEvent } from "./inbox.ts";

// Kejadian di luar toko yang di demo dimainkan lewat tombol: pelanggan membayar, kurir membawa paketnya, dan waktu yang
// berlalu. Yang diubah hanya catatan penyedia simulasinya atau jam jadwalnya, lalu kabarnya masuk lewat jalan yang sama dengan
// webhook penyedia nyata dan penyapu berkala.
export const DEMO_STEPS = ["pay", "in_transit", "delivered", "cancelled", "follow_up"] as const;
export type DemoStep = (typeof DEMO_STEPS)[number];

// Pelanggan membayar satu tagihan simulasi. Kosong bila tagihannya sudah dibayar, diganti, atau dibatalkan.
export async function simulatePayment(tenantId: string, providerRef: string): Promise<string[]> {
  if (!(await withTenant(tenantId, (tx) => paySimulatedBill(tx, providerRef)))) return [];
  return receiveEvent(tenantId, { provider: "mock", eventId: `payment.paid:${providerRef}`, kind: "payment", providerRef });
}

// Hasilnya percakapan yang harus dilanjutkan agen.
export async function simulateStep(tenantId: string, { orderCode, step }: { orderCode: string; step: DemoStep }): Promise<string[]> {
  if (step === "pay") {
    const providerRef = await withTenant(tenantId, (tx) => findSimulatedBillOf(tx, orderCode));
    if (!providerRef) throw new BusinessError("NOTHING_TO_SIMULATE", `${orderCode} tidak punya tagihan simulasi yang menunggu dibayar.`);
    return simulatePayment(tenantId, providerRef);
  }
  if (step === "follow_up") {
    const now = new Date();
    const woken = await withTenant(tenantId, async (tx) => {
      await bringFollowUpForward(tx, orderCode, now);
      return startDueFollowups(tx, { tenantId, now });
    });
    if (woken.length === 0) throw new BusinessError("NOTHING_TO_SIMULATE", `${orderCode} tidak punya tindak lanjut yang menunggu.`);
    return woken;
  }
  const providerRef = await withTenant(tenantId, (tx) => moveSimulatedParcel(tx, { orderCode, step }));
  if (!providerRef) throw new BusinessError("NOTHING_TO_SIMULATE", `Kiriman ${orderCode} tidak bisa dipindahkan ke keadaan itu.`);
  return receiveEvent(tenantId, { provider: "mock", eventId: `shipment.${step}:${providerRef}`, kind: "shipment", providerRef });
}
