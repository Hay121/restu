import { z } from "zod";
import { env } from "../../lib/env.ts";
import { ProviderError } from "../errors.ts";
import { callService, type Service } from "../http.ts";
import type { ParcelState, RateQuote, ShippingProvider } from "./provider.ts";

const biteship: Service = {
  name: "biteship",
  baseUrl: "https://api.biteship.com",
  readKey: () => env().BITESHIP_API_KEY,
  authorization: (key) => key,
  // Yang bermasalah akun kita, bukan permintaannya. Status HTTP-nya bisa 400 atau 422, jadi harus dikenali dari kodenya.
  meanings: {
    "40000001": "unavailable", // Kunci ditolak.
    "40001070": "unavailable", // Kurirnya belum diaktifkan di dasbor.
    "40002070": "unavailable", // Sama, saat memesan.
    "40009002": "unavailable", // Cara membayar ongkirnya tidak ditemukan.
    "40009003": "unavailable", // Pembayaran ongkirnya gagal.
    "42200000": "unavailable", // Jatah bulanannya habis.
    "42200002": "unavailable", // Tidak termasuk paket langganannya.
  },
};

const UNKNOWN_POSTAL_CODE = "40001001";
const NO_COURIER = "40001010";
const ALREADY_BOOKED = "40002060";
const NOT_CANCELLABLE = "40002053";
const NO_CODE = "HTTP_400"; // Pembatalan kedua ditolak tanpa kode, berbeda dari dokumentasinya.

// Semua status pesanan Biteship. Keterangannya dibaca pemilik, karena beberapa keadaan yang berbeda punya status toko yang sama.
const STATES = {
  confirmed: { status: "booked", note: "Menunggu kurir ditugaskan" },
  scheduled: { status: "booked", note: "Penjemputan sudah dijadwalkan" },
  allocated: { status: "booked", note: "Kurir sudah ditugaskan, menunggu dijemput" },
  picking_up: { status: "booked", note: "Kurir sedang menuju toko" },
  picked: { status: "in_transit", note: "Paket sudah dijemput kurir" },
  in_transit: { status: "in_transit", note: "Paket dalam perjalanan ke tujuan" },
  dropping_off: { status: "in_transit", note: "Paket sedang diantar ke penerima" },
  on_hold: { status: "in_transit", note: "Paket sedang ditahan. Tanyakan sebabnya ke kurir" },
  return_in_transit: { status: "in_transit", note: "Paket sedang dikembalikan ke toko, tidak jadi diantar" },
  delivered: { status: "delivered", note: "Paket sudah diterima" },
  cancelled: { status: "cancelled", note: "Pengiriman dibatalkan" },
  rejected: { status: "cancelled", note: "Kurir menolak pengiriman ini" },
  courier_not_found: { status: "cancelled", note: "Tidak ada kurir yang bisa menjemput" },
  returned: { status: "cancelled", note: "Paket sudah kembali ke toko, tidak sampai ke penerima" },
  disposed: { status: "cancelled", note: "Paket dimusnahkan kurir, tidak sampai ke penerima" },
} as const satisfies Record<string, Pick<ParcelState, "status" | "note">>;

const rateAnswer = z.object({
  courier_code: z.string().min(1),
  courier_service_code: z.string().min(1),
  type: z.string().min(1).nullish(), // Inilah courier_type saat memesan. Sebagian kurir tidak punya.
  price: z.number().nonnegative(),
  shipment_duration_range: z.string().nullish(),
  shipment_duration_unit: z.string().nullish(),
});
const orderAnswer = z.object({
  status: z.enum(Object.keys(STATES) as (keyof typeof STATES)[]),
  courier: z.object({ waybill_id: z.string().nullish() }).nullish(),
});
const bookedAnswer = z.object({ id: z.string().min(1), courier: orderAnswer.shape.courier });
// Dokumentasinya menjanjikan details, tetapi jawaban aslinya pada 25 Desember 2026 tidak memuatnya.
const duplicateAnswer = z.object({
  code: z.coerce.string().pipe(z.literal(ALREADY_BOOKED)),
  details: z.object({ order_id: z.string().min(1), waybill_id: z.string().nullish() }).nullish(),
});

export const biteshipShipping: ShippingProvider = {
  name: "biteship",

  async getRates({ originPostal, destPostal, weightGram, valueIdr }) {
    const answer = await callService(biteship, {
      method: "POST",
      path: "/v1/rates/couriers",
      effect: "read",
      body: {
        origin_postal_code: Number(originPostal),
        destination_postal_code: Number(destPostal),
        couriers: env().SHIPPING_COURIERS.join(","),
        items: [{ name: "Paket", quantity: 1, weight: weightGram, value: valueIdr }],
      },
      answer: z.union([z.object({ pricing: z.array(rateAnswer) }), z.object({ success: z.literal(false) })]),
      expected: [UNKNOWN_POSTAL_CODE, NO_COURIER],
    });
    return "pricing" in answer ? answer.pricing.map(toQuote) : [];
  },

  async book({ orderCode, courier, service, from, to, items, idemKey }) {
    const answer = await callService(biteship, {
      method: "POST",
      path: "/v1/orders",
      effect: "repeatable", // Biteship menolak reference_id yang sama, lalu menyebut pemesanan yang sudah memakainya.
      body: {
        origin_contact_name: from.name,
        origin_contact_phone: digitsOf(from.phone),
        origin_address: from.address,
        origin_postal_code: Number(from.postalCode),
        destination_contact_name: to.name,
        destination_contact_phone: digitsOf(to.phone),
        destination_address: to.address,
        destination_postal_code: Number(to.postalCode),
        courier_company: courier,
        courier_type: service,
        delivery_type: "now",
        order_note: `Pesanan ${orderCode}`,
        reference_id: idemKey,
        items: items.map(({ name, qty, weightGram, valueIdr }) => ({ name, quantity: qty, weight: weightGram, value: valueIdr })),
      },
      answer: z.union([bookedAnswer, duplicateAnswer]),
      expected: [ALREADY_BOOKED],
    });
    if ("id" in answer) return { providerRef: answer.id, waybill: answer.courier?.waybill_id || null };
    // Kurirnya sudah dipesan, tetapi nomornya tidak diketahui. Pemilik yang mencarinya di dasbor Biteship.
    if (!answer.details) throw new ProviderError(biteship.name, "uncertain", ALREADY_BOOKED);
    return { providerRef: answer.details.order_id, waybill: answer.details.waybill_id || null };
  },

  async getStatus({ providerRef }) {
    const { status, courier } = await readOrder(providerRef);
    return { ...STATES[status], waybill: courier?.waybill_id || null };
  },

  async cancel({ providerRef }) {
    const { success, code } = await callService(biteship, {
      method: "POST",
      path: `${orderPath(providerRef)}/cancel`,
      effect: "repeatable",
      body: { cancellation_reason_code: "others", cancellation_reason: "Dibatalkan toko" },
      answer: z.object({ success: z.boolean(), code: z.unknown().optional() }),
      expected: [NOT_CANCELLABLE, NO_CODE],
    });
    if (success) return "cancelled";
    // Ditolak karena sudah berstatus lain. Bisa jadi sudah dijemput, bisa jadi memang sudah batal.
    const { status } = STATES[(await readOrder(providerRef)).status];
    if (status === "cancelled") return "cancelled";
    if (status === "booked" && code === undefined) throw new ProviderError(biteship.name, "unavailable", "STILL_BOOKED");
    return "too_late";
  },
};

const orderPath = (providerRef: string) => `/v1/orders/${encodeURIComponent(providerRef)}`;
const readOrder = (providerRef: string) => callService(biteship, { method: "GET", path: orderPath(providerRef), effect: "read", answer: orderAnswer });

// Contoh telepon di dokumentasinya hanya berisi angka.
const digitsOf = (phone: string) => phone.replace(/\D/g, "");

const UNITS: Record<string, string> = { days: "hari", hours: "jam" };

function toQuote({ courier_code, courier_service_code, type, price, shipment_duration_range: range, shipment_duration_unit: unit }: z.output<typeof rateAnswer>): RateQuote {
  const unitName = UNITS[unit ?? ""];
  const span = [...new Set(range?.replaceAll(" ", "").split("-"))].join("-"); // "1 - 2" menjadi "1-2", dan "1 - 1" menjadi "1".
  const eta = span && unitName ? `${span} ${unitName}` : "belum diketahui";
  return { courier: courier_code, service: type ?? courier_service_code, costIdr: Math.ceil(price), eta };
}
