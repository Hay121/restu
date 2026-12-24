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
  const discountIdr = Math.round((subtotalIdr * order.discountPct) / 100);
  return { subtotalIdr, discountIdr, totalIdr: subtotalIdr - discountIdr + order.shippingCostIdr };
}
