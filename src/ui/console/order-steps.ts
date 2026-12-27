import type { OrderView } from "@/domain/orders/detail";
import type { StepKind } from "@/ui/art/step-art";

export type Step = { kind: StepKind; label: string; at: Date | null; state: "done" | "now" | "next" };
type Order = Pick<OrderView, "status" | "createdAt" | "payment" | "shipment" | "timeline">;

const STAGES: { kind: StepKind; label: string }[] = [
  { kind: "draft", label: "Draf" },
  { kind: "paid", label: "Dibayar" },
  { kind: "packing", label: "Disiapkan" },
  { kind: "courier", label: "Dikirim" },
  { kind: "home", label: "Sampai" },
];

// Yang perlu dikerjakan pemilik sekarang, di tahap yang memang gilirannya.
export const TASKS: { [status in OrderView["status"]]?: string } = {
  paid: "Barangnya bisa mulai kamu kemas. Restu yang memesan kurirnya.",
  processing: "Barangnya bisa mulai kamu kemas. Kurirnya sudah dipesan.",
};

const REACHED = { draft: 0, awaiting_payment: 1, paid: 1, processing: 2, shipped: 3, delivered: 4 };

// Tahap pesanan dari draf sampai di tangan pelanggan, dan di mana ia sekarang. Yang batal atau dananya kembali berhenti di
// sana, jadi tahap sesudahnya tidak digambar.
export function stepsOf(order: Order): Step[] {
  const { status, payment, shipment } = order;
  const times = timesOf(order);
  const stage = (index: number, state: Step["state"]): Step => ({ ...STAGES[index]!, at: times[index] ?? null, state });
  if (status === "cancelled") return [stage(0, "done"), { kind: "cancelled", label: "Dibatalkan", at: lastOf(order, "order.cancelled"), state: "now" }];
  if (status === "refunded") {
    const sent = shipment?.status === "delivered" ? [stage(4, "done")] : shipment?.status === "in_transit" ? [stage(3, "done")] : [];
    const back: Step = { kind: "refunded", label: "Dana kembali", at: lastOf(order, "order.refunded"), state: "now" };
    return [stage(0, "done"), ...(payment?.paidAt ? [stage(1, "done")] : []), ...sent, back];
  }
  const now = REACHED[status];
  const steps = STAGES.map((_, index) => stage(index, index < now ? "done" : index === now ? "now" : "next"));
  return status === "awaiting_payment" ? steps.map((step, index) => (index === now ? { ...step, label: "Menunggu bayar" } : step)) : steps;
}

const lastOf = ({ timeline }: Order, ...actions: string[]) => timeline.findLast(({ action }) => actions.includes(action))?.at ?? null;

// Pesanan contoh dibuat sebelum ada catatannya, jadi sebagian waktunya tidak diketahui dan tidak ditulis.
const timesOf = (order: Order) => [order.createdAt, order.payment?.paidAt ?? null, lastOf(order, "order.courier_booked"), lastOf(order, "order.shipped"), lastOf(order, "order.delivered")];
