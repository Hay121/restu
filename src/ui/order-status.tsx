import { Ban, CircleCheck, Clock, FilePen, Package, PackageCheck, Truck, Undo2, type LucideIcon } from "lucide-react";
import type { ORDER_STATUSES } from "@/db/schema";

type OrderStatus = (typeof ORDER_STATUSES)[number];

const STATUS: Record<OrderStatus, { label: string; icon: LucideIcon; finished?: true }> = {
  draft: { label: "Draf", icon: FilePen },
  awaiting_payment: { label: "Menunggu bayar", icon: Clock },
  paid: { label: "Lunas", icon: CircleCheck },
  processing: { label: "Disiapkan", icon: Package },
  shipped: { label: "Dikirim", icon: Truck },
  delivered: { label: "Sampai", icon: PackageCheck, finished: true },
  cancelled: { label: "Dibatalkan", icon: Ban, finished: true },
  refunded: { label: "Dana kembali", icon: Undo2, finished: true },
};

export const orderStatusLabel = (status: OrderStatus) => STATUS[status].label;

// Sengaja tanpa warna kendali: warna itu khusus untuk siapa yang memutuskan, bukan status pesanan.
export function OrderStatusLabel({ status }: { status: OrderStatus }) {
  const { label, icon: Icon, finished } = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm whitespace-nowrap ${finished ? "font-semibold" : "font-bold"}`}>
      <Icon size={17} strokeWidth={2} className="shrink-0" aria-hidden /> {label}
    </span>
  );
}
