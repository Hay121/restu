import { describe, expect, it, vi } from "vitest";
import { biteshipShipping } from "@/integrations/shipping/biteship";
import { answerWith, networkError, timeout, type Reply } from "./penyedia-tiruan";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
vi.stubEnv("BITESHIP_API_KEY", "biteship_test.uji");

const headers = { accept: "application/json", authorization: "biteship_test.uji" };
const sending = { ...headers, "content-type": "application/json" };
const failure = (kind: string, code: string) => expect.objectContaining({ provider: "biteship", kind, code });
const refusal = (code: number, more = {}): Reply => [400, { success: false, error: "Kalimat dari Biteship", code, ...more }];
const parcel = { providerRef: "5dd599ebdefcd4158eb8470b", raw: {} };

describe("menanyakan ongkir", () => {
  const request = { originPostal: "16122", destPostal: "12810", weightGram: 460, valueIdr: 170_000 };
  const rate = { courier_code: "sicepat", courier_service_code: "reg", type: "reg", price: 12_000, shipment_duration_range: "1 - 2", shipment_duration_unit: "days" };
  const ratesFrom = (...pricing: object[]) => {
    answerWith([200, { success: true, code: 20001007, pricing }]);
    return biteshipShipping.getRates(request);
  };

  it("mengirim kode pos, daftar kurir, dan satu paket", async () => {
    const sent = answerWith([200, { success: true, code: 20001007, pricing: [rate] }]);
    expect(await biteshipShipping.getRates(request)).toEqual([{ courier: "sicepat", service: "reg", costIdr: 12_000, eta: "1-2 hari" }]);
    expect(sent).toEqual([
      {
        method: "POST",
        url: "https://api.biteship.com/v1/rates/couriers",
        headers: sending,
        body: {
          origin_postal_code: 16122,
          destination_postal_code: 12810,
          couriers: "jne,sicepat,jnt,anteraja",
          items: [{ name: "Paket", quantity: 1, weight: 460, value: 170_000 }],
        },
      },
    ]);
  });

  it("layanannya memakai kode yang nanti dikirim saat memesan", async () => {
    const [named, unnamed] = await ratesFrom({ ...rate, courier_service_code: "service-reg" }, { ...rate, type: undefined, courier_service_code: "ft" });
    expect([named?.service, unnamed?.service]).toEqual(["reg", "ft"]); // jntcargo tidak punya type.
  });

  it.each([
    [{ shipment_duration_range: "3 - 6", shipment_duration_unit: "hours" }, "3-6 jam"],
    [{ shipment_duration_range: "1", shipment_duration_unit: "days" }, "1 hari"],
    [{ shipment_duration_range: "2", shipment_duration_unit: "weeks" }, "belum diketahui"],
    [{ shipment_duration_range: null, shipment_duration_unit: null }, "belum diketahui"],
    [{ shipment_duration_range: undefined, shipment_duration_unit: undefined }, "belum diketahui"],
  ])("lama kirim %j ditulis: %s", async (duration, eta) => {
    expect((await ratesFrom({ ...rate, ...duration }))[0]?.eta).toBe(eta);
  });

  it("pecahan rupiah dibulatkan ke atas, supaya toko tidak menalangi", async () => {
    expect((await ratesFrom({ ...rate, price: 12_000.2 }))[0]?.costIdr).toBe(12_001);
  });

  it.each([40001001, 40001010])("kode %i berarti tidak ada kurir ke sana, bukan gangguan", async (code) => {
    answerWith(refusal(code));
    expect(await biteshipShipping.getRates(request)).toEqual([]);
  });

  it("perkiraan yang awal dan akhirnya sama ditulis satu angka", async () => {
    expect(await ratesFrom({ ...rate, shipment_duration_range: "1 - 1" })).toMatchObject([{ eta: "1 hari" }]);
    expect(await ratesFrom({ ...rate, shipment_duration_range: "1 - 11" })).toMatchObject([{ eta: "1-11 hari" }]);
  });

  // Status HTTP untuk kode-kode ini tidak selalu menunjukkan bahwa yang bermasalah akunnya.
  it.each([
    [400, 40000001],
    [400, 40001070],
    [402, 40200000],
    [422, 42200000],
    [422, 42200002],
  ])("masalah di akun kita (%i, kode %i) berarti belum dikerjakan", async (status, code) => {
    answerWith([status, { success: false, code }]);
    await expect(biteshipShipping.getRates(request)).rejects.toEqual(failure("unavailable", String(code)));
  });

  it("diulang bila tidak terjawab, karena bertanya tidak mengubah apa pun", async () => {
    const sent = answerWith(timeout(), [200, { success: true, pricing: [] }]);
    expect(await biteshipShipping.getRates(request)).toEqual([]);
    expect(sent).toHaveLength(2);

    answerWith(timeout(), timeout(), timeout());
    await expect(biteshipShipping.getRates(request)).rejects.toEqual(failure("unavailable", "TIMEOUT"));
  });
});

describe("memesan kurir", () => {
  const request = {
    orderCode: "KTH-1012",
    courier: "sicepat",
    service: "reg",
    from: { name: "Kopi Tepi Hujan", phone: "0812-0000-0100", address: "Jl. Contoh No. 1, Bogor Tengah", postalCode: "16122" },
    to: { name: "Sari Wulandari", phone: "+62 812-0000-0101", address: "Jl. Contoh No. 7, Tebet, Jakarta Selatan", postalCode: "12810" },
    items: [
      { name: "Kopi Arabika Halimun 200 g", qty: 2, weightGram: 230, valueIdr: 85_000 },
      { name: "Keripik Talas 150 g", qty: 1, weightGram: 170, valueIdr: 22_000 },
    ],
    idemKey: "kurir:pesanan-1:1",
  };
  const booked: Reply = [200, { success: true, id: "kiriman-1", status: "confirmed", courier: { waybill_id: "WYB-1112223333443" } }];

  it("mengirim pengirim, penerima, dan isi paketnya", async () => {
    const sent = answerWith(booked);
    expect(await biteshipShipping.book(request)).toEqual({ providerRef: "kiriman-1", waybill: "WYB-1112223333443" });
    expect(sent).toEqual([
      {
        method: "POST",
        url: "https://api.biteship.com/v1/orders",
        headers: sending,
        body: {
          origin_contact_name: "Kopi Tepi Hujan",
          origin_contact_phone: "081200000100",
          origin_address: "Jl. Contoh No. 1, Bogor Tengah",
          origin_postal_code: 16122,
          destination_contact_name: "Sari Wulandari",
          destination_contact_phone: "6281200000101",
          destination_address: "Jl. Contoh No. 7, Tebet, Jakarta Selatan",
          destination_postal_code: 12810,
          courier_company: "sicepat",
          courier_type: "reg",
          delivery_type: "now",
          order_note: "Pesanan KTH-1012",
          reference_id: "kurir:pesanan-1:1",
          items: [
            { name: "Kopi Arabika Halimun 200 g", quantity: 2, weight: 230, value: 85_000 },
            { name: "Keripik Talas 150 g", quantity: 1, weight: 170, value: 22_000 },
          ],
        },
      },
    ]);
  });

  it.each([{ waybill_id: null }, { waybill_id: "" }, {}, null])("resi yang belum ada tidak dikarang: %j", async (courier) => {
    answerWith([200, { success: true, id: "kiriman-1", courier }]);
    expect(await biteshipShipping.book(request)).toEqual({ providerRef: "kiriman-1", waybill: null });
  });

  it("jawaban yang hilang tidak memanggil dua kurir: pemesanan yang sudah ada dipakai lagi", async () => {
    const sent = answerWith(timeout(), refusal(40002060, { details: { order_id: "kiriman-lama", waybill_id: "WYB-1", reference_id: "kurir:pesanan-1:1" } }));
    expect(await biteshipShipping.book(request)).toEqual({ providerRef: "kiriman-lama", waybill: "WYB-1" });
    expect(sent[1]).toEqual(sent[0]);
  });

  // Dokumentasinya menjanjikan nomor pemesanan yang lama, tetapi jawaban aslinya pada 25 Desember 2026 tidak memuatnya.
  it("pemesanan yang sudah ada tetapi tidak disebut nomornya tetap belum pasti, dan tidak dipesan lagi", async () => {
    const sent = answerWith(timeout(), refusal(40002060));
    await expect(biteshipShipping.book(request)).rejects.toEqual(failure("uncertain", "40002060"));
    expect(sent).toHaveLength(2);
  });

  // Kalau disebut belum dikerjakan, simulasi menggantikannya padahal kurir aslinya mungkin sudah berangkat.
  it("tetap belum pasti bila tidak pernah terjawab", async () => {
    answerWith(timeout(), networkError("ECONNREFUSED"), networkError("ECONNREFUSED"));
    await expect(biteshipShipping.book(request)).rejects.toEqual(failure("uncertain", "TIMEOUT"));
  });

  it.each([
    [40002070, "unavailable"], // Kurirnya belum diaktifkan di akun kita.
    [40009002, "unavailable"], // Ongkirnya tidak bisa dibayar dari akun kita.
    [40009003, "unavailable"],
    [40002020, "rejected"], // Kode posnya salah.
    [40002023, "rejected"], // Kurir instan butuh titik peta.
  ])("kode %i berarti %s", async (code, kind) => {
    answerWith(refusal(code));
    await expect(biteshipShipping.book(request)).rejects.toEqual(failure(kind, String(code)));
  });
});

describe("menanyakan kiriman", () => {
  const state = (status: unknown, courier: unknown = { waybill_id: "WYB-1" }): Reply => [200, { success: true, id: parcel.providerRef, status, courier }];
  const ask = async (...reply: Parameters<typeof state>) => {
    answerWith(state(...reply));
    return biteshipShipping.getStatus(parcel);
  };

  it("membaca status, resi, dan keterangannya", async () => {
    const sent = answerWith(state("picking_up"));
    expect(await biteshipShipping.getStatus(parcel)).toEqual({ status: "booked", waybill: "WYB-1", note: "Kurir sedang menuju toko" });
    expect(sent).toEqual([{ method: "GET", url: `https://api.biteship.com/v1/orders/${parcel.providerRef}`, headers, body: undefined }]);
    expect(await ask("confirmed", null)).toMatchObject({ waybill: null });
  });

  it.each([
    ["confirmed", "booked"],
    ["scheduled", "booked"],
    ["allocated", "booked"],
    ["picking_up", "booked"],
    ["picked", "in_transit"],
    ["in_transit", "in_transit"],
    ["dropping_off", "in_transit"],
    ["on_hold", "in_transit"],
    ["return_in_transit", "in_transit"],
    ["delivered", "delivered"],
    ["cancelled", "cancelled"],
    ["rejected", "cancelled"],
    ["courier_not_found", "cancelled"],
    ["returned", "cancelled"],
    ["disposed", "cancelled"],
  ])("%s berarti %s", async (status, expected) => {
    expect((await ask(status)).status).toBe(expected);
  });

  // Pemilik harus tahu bedanya, walau di toko statusnya sama.
  it.each([
    ["on_hold", /ditahan/],
    ["return_in_transit", /dikembalikan ke toko/],
    ["returned", /tidak sampai/],
    ["disposed", /dimusnahkan/],
    ["courier_not_found", /Tidak ada kurir/],
  ])("%s diterangkan apa adanya", async (status, words) => {
    expect((await ask(status)).note).toMatch(words);
  });

  it("rujukan tidak bisa membelokkan alamat permintaannya", async () => {
    const sent = answerWith(state("confirmed"));
    await biteshipShipping.getStatus({ ...parcel, providerRef: "../couriers?x=1" });
    expect(sent[0]?.url).toBe("https://api.biteship.com/v1/orders/..%2Fcouriers%3Fx%3D1");
  });

  it.each(["terbang", null, undefined])("status yang tidak dikenal tidak ditebak: %s", async (status) => {
    await expect(ask(status)).rejects.toEqual(failure("unavailable", "UNREADABLE_ANSWER"));
  });
});

describe("membatalkan kurir", () => {
  const tooLate = refusal(40002053);
  const state = (status: string): Reply => [200, { success: true, status, courier: null }];

  it("mengirim alasannya", async () => {
    const sent = answerWith(state("cancelled"));
    expect(await biteshipShipping.cancel(parcel)).toBe("cancelled");
    expect(sent).toEqual([
      {
        method: "POST",
        url: `https://api.biteship.com/v1/orders/${parcel.providerRef}/cancel`,
        headers: sending,
        body: { cancellation_reason_code: "others", cancellation_reason: "Dibatalkan toko" },
      },
    ]);
  });

  it.each(["picked", "in_transit", "delivered"])("terlambat bila paketnya sudah %s", async (status) => {
    answerWith(tooLate, state(status));
    expect(await biteshipShipping.cancel(parcel)).toBe("too_late");
  });

  // Kode galatnya sama dengan yang terlambat. Bedanya baru terlihat dari statusnya.
  it("yang ternyata sudah batal tidak disebut terlambat", async () => {
    answerWith(timeout(), tooLate, state("cancelled"));
    expect(await biteshipShipping.cancel(parcel)).toBe("cancelled");
  });

  // Begitulah jawaban aslinya untuk pembatalan kedua: ditolak tanpa kode.
  it("penolakan tanpa kode diperiksa statusnya dulu", async () => {
    const withoutCode: Reply = [400, { success: false, error: "Cannot cancel order because order is on process of canceling" }];
    answerWith(timeout(), withoutCode, state("cancelled"));
    expect(await biteshipShipping.cancel(parcel)).toBe("cancelled");
    answerWith(withoutCode, state("picked"));
    expect(await biteshipShipping.cancel(parcel)).toBe("too_late");
    answerWith(withoutCode, state("confirmed"));
    await expect(biteshipShipping.cancel(parcel)).rejects.toEqual(failure("unavailable", "STILL_BOOKED"));
  });

  it("belum pasti bila tidak terjawab", async () => {
    answerWith(timeout(), timeout(), timeout());
    await expect(biteshipShipping.cancel(parcel)).rejects.toEqual(failure("uncertain", "TIMEOUT"));
  });
});
