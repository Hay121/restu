import { z } from "zod";
import { BusinessError } from "../../domain/errors.ts";
import { priceDraft, upsertDraftOrder as upsert, type DraftRequest } from "../../domain/orders/draft.ts";
import { listActiveOrders } from "../../domain/orders/find.ts";
import { findBillBelievedUnpaid } from "../../domain/payments/bill.ts";
import { paymentProvider } from "../../integrations/payments/index.ts";
import { formatRupiah } from "../../lib/money.ts";
import { discountLimits } from "../policy/rules.ts";
import { courierLine, destinationLine, discountLine, goodsLine } from "./card-lines.ts";
import { item, postalCode, reason } from "./inputs.ts";
import { defineTool, servedBy, type RunContext } from "./tool.ts";

const input = z.object({
  reason,
  items: z
    .array(item.extend({ note: z.string().max(80).optional().describe("Permintaan khusus, misalnya: giling halus.") }))
    .min(1)
    .max(20),
  destination: z
    .object({
      recipient: z.string().min(1).max(80),
      street: z.string().min(5).max(200).describe("Nama jalan dan nomor, dari pelanggan atau alamat tersimpan."),
      city: z.string().min(1).max(80),
      postal_code: postalCode,
    })
    .optional(),
  shipping_quote_id: z.string().max(60).optional().describe("quote_id dari check_shipping_rates."),
});

export const upsertDraftOrder = defineTool({
  name: "upsert_draft_order",
  label: "Buat atau ubah draf pesanan",
  description:
    "Menyimpan draf pesanan pelanggan dan mereservasi stoknya. Setiap panggilan menulis ulang seluruh isi draf, jadi kirim semua barang, " +
    "tujuan, dan quote_id, bukan hanya yang berubah. Harga dan total dihitung sistem. Bila `missing` tidak kosong, draf belum bisa ditagih. " +
    "Bila pesanan sebelumnya sudah ditagih tetapi belum dibayar, tagihannya dibatalkan dan diganti draf ini; beri tahu pelanggan. " +
    "Pesanan yang sudah dibayar tidak bisa diubah: draf ini menjadi pesanan baru di sampingnya, jadi isi hanya barang tambahannya.",
  input,
  risk: "write_internal",
  scopes: ["customer"],
  source: "basis data",
  // Tagihan lama diganti draf ini, kecuali sudah dibayar. Pelunasannya bisa baru tercatat selagi agen bekerja,
  // atau baru diketahui penyedianya. Sesudah agen mengeceknya, draf ini adalah pesanan tambahan.
  async load(tx, input, ctx) {
    const request = draftRequest(input, ctx);
    return { request, draft: await priceDraft(tx, request), bill: await findBillBelievedUnpaid(tx, servedBy(ctx).customerId, ctx.unpaidOrders) };
  },
  card: ({ facts: { request, draft, bill } }) => ({
    title: `Simpan draf pesanan ${formatRupiah(draft.price.totalIdr)}`,
    button: "Simpan draf",
    risk: "sedang",
    undo: "Draf bisa diubah lagi sebelum ditagih.",
    impact: [
      goodsLine(draft.items),
      ...(request.destination ? [destinationLine(request.destination)] : []),
      ...(draft.price.shipping ? [courierLine(draft.price.shipping)] : []),
      ...(draft.price.discountPct > 0 ? [discountLine(draft.price)] : []),
      { label: "Total", after: `${formatRupiah(draft.price.totalIdr)}, ${draft.missing.length > 0 ? "ongkir belum ada" : `termasuk ongkir ${formatRupiah(draft.price.shippingCostIdr)}`}` },
      ...(draft.droppedDiscount ? [{ label: "Diskon", before: `${draft.droppedDiscount.percent}%`, after: `dilepas, karena ${draft.droppedDiscount.why}` }] : []),
      ...(bill ? [{ label: "Tagihan lama", after: `${bill.orderCode} dibatalkan dan diganti draf ini` }] : []),
    ],
    evidence: [],
    form: null,
  }),
  callOut: async ({ facts: { bill } }) => bill && (bill.status === "paid" ? "paid" : paymentProvider(bill.provider).getStatus(bill)),
  async run(tx, { facts: { request, bill }, external: billState, ctx }) {
    if (bill && billState === "paid") {
      throw new BusinessError(
        "ALREADY_PAID",
        `${bill.orderCode} sudah dibayar, jadi tidak bisa diubah lagi. Panggil check_payment_status, beri tahu pelanggan, ` +
          "lalu tanyakan apakah ia mau memesan tambahan.",
      );
    }
    const order = await upsert(tx, request);
    // Tagihannya berubah tepat di antara pemeriksaan tadi dan penyimpanan ini. Semuanya batal, dan model mencoba lagi.
    if (bill && order.replacedCode !== bill.orderCode) {
      throw new BusinessError("ORDER_CHANGED", `Tagihan ${bill.orderCode} baru saja berubah. Coba sekali lagi.`);
    }
    // Paling banyak satu pesanan yang belum dibayar, yaitu draf ini. Jadi pesanan aktif yang lain pasti sudah lunas.
    const paid = (await listActiveOrders(tx, servedBy(ctx).customerId)).map(({ code }) => code).filter((code) => code !== order.code);
    const notes = [
      ...(paid.length > 0 ? [`${paid.join(" dan ")} sudah dibayar dan tidak ikut berubah. Draf ini terpisah, jadi jangan masukkan lagi barang yang sudah dibayar di sana, kecuali pelanggan memintanya lagi.`] : []),
      ...(order.droppedDiscount ? [`Diskon ${order.droppedDiscount.percent}% dilepas karena ${order.droppedDiscount.why}. Kalau pelanggan masih memintanya, panggil apply_discount lagi.`] : []),
    ];
    return {
      order_code: order.code,
      items: order.items.map(({ name, qty, unitPriceIdr, note }) => ({
        name,
        qty,
        unit_price_idr: unitPriceIdr,
        line_total_idr: unitPriceIdr * qty,
        note,
      })),
      subtotal_idr: order.subtotalIdr,
      ...(order.discountPct > 0 && { discount_pct: order.discountPct, discount_idr: order.discountIdr }),
      shipping_cost_idr: order.shippingCostIdr,
      total_idr: order.totalIdr,
      missing: order.missing,
      ...(order.replacedCode && { replaced_order: order.replacedCode }),
      ...(notes.length > 0 && { note: notes.join(" ") }),
    };
  },
  describe({ items }, output) {
    if (!output) return `Menyimpan draf berisi ${items.length} jenis barang`;
    const goods = output.items.map(({ qty, name }) => `${qty} ${name}`).join(", ");
    return `Draf ${output.order_code}: ${goods}. Total ${formatRupiah(output.total_idr)}`;
  },
});

function draftRequest({ items, destination, shipping_quote_id: shippingQuoteId }: z.output<typeof input>, ctx: RunContext): DraftRequest {
  const { tenantId, mandate, now } = ctx;
  const { conversationId, customerId } = servedBy(ctx);
  return {
    tenantId,
    conversationId,
    customerId,
    now,
    items,
    destination: destination && {
      recipient: destination.recipient,
      street: destination.street,
      city: destination.city,
      postalCode: destination.postal_code,
    },
    shippingQuoteId,
    discountLimits: discountLimits(mandate),
  };
}
