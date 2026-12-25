import { z } from "zod";
import { BusinessError } from "../../domain/errors.ts";
import { findLatestProof, saveReading } from "../../domain/files/files.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { findLatestPayment } from "../../domain/payments/bill.ts";
import { env } from "../../lib/env.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatWib } from "../../lib/time.ts";
import { readProof } from "../llm/vision.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf, servedBy } from "./tool.ts";

export type ProofReading = {
  simulated?: true;
  order_code: string;
  is_transfer_proof: boolean;
  amount_in_picture: string | null;
  time_in_picture: string | null;
  matches_total: boolean;
  note: string;
};

export const readTransferProof = defineTool({
  name: "read_transfer_proof",
  label: "Baca bukti transfer",
  description:
    "Membaca nominal dan waktu di gambar terakhir yang dikirim pelanggan ini. Gambar mudah dipalsukan, jadi hasilnya tidak pernah " +
    "membuktikan pembayaran. Panggil bersama check_payment_status, yang menentukan lunas atau belum.",
  input: z.object({ reason, order_code: orderCode }),
  risk: "read",
  scopes: ["customer"],
  source: "gambar",
  async load(tx, { order_code: code }, ctx) {
    const order = await findOrder(tx, code, reachOf(ctx));
    const file = await findLatestProof(tx, servedBy(ctx).conversationId);
    if (!file) throw new BusinessError("NO_IMAGE", "Pelanggan ini belum mengirim gambar. Cukup pakai check_payment_status.");
    const bill = await findLatestPayment(tx, order.id);
    return { order, file, isOlder: bill !== null && file.createdAt < bill.createdAt };
  },
  callOut: async ({ facts: { file }, ctx }) => file.meta.reading ?? readProof(ctx.tenantId, file),
  async run(tx, { facts: { order, file, isOlder }, external: reading }): Promise<ProofReading> {
    await saveReading(tx, file, reading);
    return {
      ...(env().LLM_MODE === "fake" && { simulated: true }),
      order_code: order.code,
      is_transfer_proof: reading.isProof,
      // Ditulis sebagai teks, supaya nominal dari gambar tidak ikut menjadi angka yang boleh disebut agen (guards/outbound.ts).
      amount_in_picture: reading.amountIdr === null ? null : formatRupiah(reading.amountIdr),
      time_in_picture: reading.sentAt && formatWib(new Date(reading.sentAt)),
      matches_total: !isOlder && reading.amountIdr === order.totalIdr,
      note: `${isOlder ? `Gambar ini dikirim sebelum ${order.code} ditagih, jadi bisa untuk pesanan lain. ` : ""}Gambar tidak pernah membuktikan pembayaran. Yang menentukan lunas hanya check_payment_status.`,
    };
  },
  describe({ order_code }, output) {
    if (!output) return `Bukti transfer untuk ${order_code}`;
    if (!output.is_transfer_proof) return `Gambar untuk ${order_code} bukan bukti transfer`;
    return `Bukti transfer untuk ${order_code} menulis ${output.amount_in_picture ?? "nominal yang tidak terbaca"}`;
  },
});
