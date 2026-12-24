// Uang selalu bilangan bulat rupiah.

const thousands = new Intl.NumberFormat("id-ID");

export function formatRupiah(amountIdr: number): string {
  return `${amountIdr < 0 ? "-" : ""}Rp${thousands.format(Math.abs(amountIdr))}`;
}

// Total = jumlah (harga katalog x banyaknya) - diskon + ongkir. Diskon tidak memotong ongkir.
export function calculateTotals(order: {
  items: { unitPriceIdr: number; qty: number }[];
  discountPct: number;
  shippingCostIdr: number;
}) {
  const subtotalIdr = order.items.reduce((sum, item) => sum + item.unitPriceIdr * item.qty, 0);
  return { subtotalIdr, ...applyDiscount({ ...order, subtotalIdr }) };
}

export function applyDiscount(order: { subtotalIdr: number; discountPct: number; shippingCostIdr: number }) {
  const discountIdr = Math.round((order.subtotalIdr * order.discountPct) / 100);
  return { discountIdr, totalIdr: order.subtotalIdr - discountIdr + order.shippingCostIdr };
}

// Isian yang bisa diubah pemilik di Kartu Restu, ditulis seperti di tombolnya: "15%" atau "Rp65.000".
export const formatField = (field: string, value: unknown) =>
  field === "percent" ? `${value}%` : field === "amount_idr" ? formatRupiah(Number(value)) : String(value);

const percent = new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 1 });

// Untung sebagai bagian dari harga barang sesudah diskon. Ongkir tidak dihitung, karena diteruskan ke kurir.
export function formatMargin(order: { subtotalIdr: number; discountIdr: number; costIdr: number }): string {
  const goodsIdr = order.subtotalIdr - order.discountIdr;
  return goodsIdr > 0 ? percent.format((goodsIdr - order.costIdr) / goodsIdr) : "tidak ada";
}
