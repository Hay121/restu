import type { Address, OrderShipping } from "../../db/schema.ts";
import { courierName } from "../../lib/courier.ts";
import { formatRupiah } from "../../lib/money.ts";

// Baris Kartu Restu yang dipakai lebih dari satu tool.

export const goodsLine = (items: { qty: number; name: string; note: string | null }[]) => ({
  label: "Barang",
  after: items.map(({ qty, name, note }) => (note ? `${qty} ${name} (${note})` : `${qty} ${name}`)).join(", "),
});

export const courierLine = (shipping: Pick<OrderShipping, "courier" | "service">) => ({ label: "Kurir", after: courierName(shipping) });

export const discountLine = ({ discountPct, discountIdr }: { discountPct: number; discountIdr: number }) => ({
  label: "Diskon",
  after: `${discountPct}% (${formatRupiah(discountIdr)})`,
});

export const destinationLine = ({ recipient, street, city, postalCode }: Address & { recipient?: string }) => ({
  label: "Kirim ke",
  after: [recipient, street, `${city} ${postalCode}`].filter(Boolean).join(", "),
});
