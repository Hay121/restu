export type RateRequest = { originPostal: string; destPostal: string; weightGram: number; valueIdr: number };
export type RateQuote = { courier: string; service: string; costIdr: number; eta: string };

export type Party = { name: string; phone: string; address: string; postalCode: string };
export type BookingRequest = {
  orderCode: string;
  courier: string;
  service: string;
  from: Party;
  to: Party;
  items: { name: string; qty: number; weightGram: number; valueIdr: number }[]; // Berat dan harga untuk satu barang.
  // Kunci yang sama selalu menghasilkan pemesanan yang sama, jadi percobaan ulang tidak memanggil dua kurir.
  idemKey: string;
};

// raw: catatan penyedia yang tersimpan bersama kirimannya (shipments.raw).
export type Parcel = { providerRef: string; raw: Record<string, unknown> };
export type ParcelState = {
  status: "booked" | "in_transit" | "delivered" | "cancelled";
  waybill: string | null; // Ada penyedia yang baru memberi nomor resi beberapa saat sesudah dipesan.
  note: string; // Keadaan aslinya menurut penyedia, dalam kalimat untuk pemilik.
};

export interface ShippingProvider {
  name: "biteship" | "mock";
  // Daftar kosong berarti tidak ada kurir yang melayani tujuan itu.
  getRates(request: RateRequest): Promise<RateQuote[]>;
  book(request: BookingRequest): Promise<{ providerRef: string; waybill: string | null }>;
  getStatus(parcel: Parcel): Promise<ParcelState>;
  // "too_late" berarti paketnya sudah di tangan kurir.
  cancel(parcel: Parcel): Promise<"cancelled" | "too_late">;
}
