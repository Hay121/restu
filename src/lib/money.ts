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

// Dampak diskon untuk Kartu Restu. Penggesernya memakai fungsi yang sama dengan server, jadi pratinjaunya tidak bisa beda.
export function discountImpact(goods: { currentPct: number; subtotalIdr: number; shippingCostIdr: number; costIdr: number }, percent: number) {
  const priceAt = (discountPct: number) => {
    const { discountIdr, totalIdr } = applyDiscount({ ...goods, discountPct });
    return { total: formatRupiah(totalIdr), margin: formatMargin({ ...goods, discountIdr }) };
  };
  const [before, after] = [priceAt(goods.currentPct), priceAt(percent)];
  return [
    { label: "Total", before: before.total, after: after.total },
    { label: "Margin perkiraan", before: before.margin, after: after.margin },
  ];
}

// Isian yang bisa diubah pemilik di Kartu Restu, ditulis seperti di tombolnya: "15%", "Rp65.000", atau "2 pesan".
export function formatField(field: string, value: unknown): string {
  if (field === "percent") return `${value}%`;
  if (field === "amount_idr") return formatRupiah(Number(value));
  return Array.isArray(value) ? `${value.length} pesan` : String(value);
}

const percent = new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 1 });

// Untung sebagai bagian dari harga barang sesudah diskon. Ongkir tidak dihitung, karena diteruskan ke kurir.
export function formatMargin(order: { subtotalIdr: number; discountIdr: number; costIdr: number }): string {
  const goodsIdr = order.subtotalIdr - order.discountIdr;
  return goodsIdr > 0 ? percent.format((goodsIdr - order.costIdr) / goodsIdr) : "tidak ada";
}
