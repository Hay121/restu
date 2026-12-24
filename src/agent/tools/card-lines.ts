import type { Address } from "../../db/schema.ts";

// Baris Kartu Restu yang dipakai lebih dari satu tool.

export const goodsLine = (items: { qty: number; name: string; note: string | null }[]) => ({
  label: "Barang",
  after: items.map(({ qty, name, note }) => (note ? `${qty} ${name} (${note})` : `${qty} ${name}`)).join(", "),
});

export const destinationLine = ({ recipient, street, city, postalCode }: Address & { recipient?: string }) => ({
  label: "Kirim ke",
  after: [recipient, street, `${city} ${postalCode}`].filter(Boolean).join(", "),
});
