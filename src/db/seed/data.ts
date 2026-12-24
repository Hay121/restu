// Isi toko demo (PRD §8). Semuanya fiktif, kecuali kode pos yang dibutuhkan untuk ongkir.
import type { Address, ProductConstraints } from "../schema.ts";

export const STORE = {
  name: "Kopi Tepi Hujan",
  slugPrefix: "kopi-tepi-hujan",
  ownerName: "Rina",
  originPostalCode: "16122",
  phone: "0812-0000-0100",
  originAddress: "Jl. Contoh No. 1, Bogor Tengah",
  orderPrefix: "KTH",
  firstOrderNumber: 1_001,
};

// Batas Kuasa bawaan (PRD §5.5).
export const DEFAULT_MANDATE = {
  autonomy_level: "mandat",
  discount: { auto_max_pct: 10, hard_max_pct: 30 },
  order: { auto_max_idr: 2_000_000 },
  refund: { auto_max_idr: 0 },
  shipping: { auto_book_when_paid: true, cost_tolerance_idr: 5_000 },
  stock: { auto_adjust_max_units: 0 },
  messaging: { active_window_hours: 24, proactive_requires_approval: true },
  approval: { ttl_minutes: 30 },
  breaker: {
    agent_messages_per_conversation_per_hour: 30,
    discount_total_per_day_idr: 500_000,
    refunds_per_day: 5,
    bulk_recipients_per_day: 100,
    runs_per_day: 500,
  },
};

type SeedProduct = {
  sku: string;
  name: string;
  priceIdr: number;
  costIdr: number;
  stock: number;
  weightGram: number;
  constraints?: ProductConstraints;
};

export const PRODUCTS: SeedProduct[] = [
  { sku: "KTH-HLM-200", name: "Kopi Arabika Halimun 200 g", priceIdr: 85_000, costIdr: 52_700, stock: 24, weightGram: 230 },
  { sku: "KTH-PTG-200", name: "Kopi Arabika Puntang 200 g", priceIdr: 95_000, costIdr: 60_000, stock: 12, weightGram: 230 },
  { sku: "KTH-GYO-200", name: "Kopi Arabika Gayo 200 g", priceIdr: 90_000, costIdr: 58_000, stock: 3, weightGram: 230 },
  { sku: "KTH-RBS-200", name: "Kopi Robusta Bogor 200 g", priceIdr: 55_000, costIdr: 30_000, stock: 40, weightGram: 230 },
  { sku: "KTH-DRP-10", name: "Drip Bag isi 10", priceIdr: 75_000, costIdr: 45_000, stock: 30, weightGram: 180 },
  {
    sku: "KTH-CBR-1L",
    name: "Cold Brew 1 liter",
    priceIdr: 65_000,
    costIdr: 35_000,
    stock: 8,
    weightGram: 1_100,
    constraints: { onlyService: "instan", onlyPostalPrefix: "16" },
  },
  { sku: "KTH-GAR-250", name: "Gula Aren Cair 250 ml", priceIdr: 35_000, costIdr: 20_000, stock: 20, weightGram: 350 },
  { sku: "KTH-KTL-150", name: "Keripik Talas 150 g", priceIdr: 22_000, costIdr: 12_000, stock: 50, weightGram: 170 },
  { sku: "KTH-HMP-01", name: "Hampers Hujan Sore", priceIdr: 245_000, costIdr: 160_000, stock: 6, weightGram: 900 },
  { sku: "KTH-SDH-SET", name: "Set seduh manual pemula", priceIdr: 189_000, costIdr: 130_000, stock: 5, weightGram: 600 },
  { sku: "KTH-FLT-100", name: "Kertas saring kopi isi 100", priceIdr: 45_000, costIdr: 28_000, stock: 15, weightGram: 120 },
  { sku: "KTH-TMB-350", name: "Tumbler 350 ml", priceIdr: 120_000, costIdr: 80_000, stock: 0, weightGram: 300 },
];

type CustomerKey = "sari" | "dimas" | "yoga" | "intan" | "ratna" | "fajar" | "lia" | "iseng";

export const CUSTOMERS: Record<CustomerKey, { displayName: string; phone: string; address: Address | null }> = {
  sari: {
    displayName: "Sari Wulandari",
    phone: "0812-0000-0101",
    address: { street: "Jl. Contoh No. 7", city: "Tebet, Jakarta Selatan", postalCode: "12810" },
  },
  dimas: {
    displayName: "Dimas Aryo",
    phone: "0812-0000-0102",
    address: { street: "Jl. Contoh No. 12", city: "Dramaga, Bogor", postalCode: "16680" },
  },
  yoga: {
    displayName: "Yoga Pratama",
    phone: "0812-0000-0103",
    address: { street: "Jl. Contoh No. 21", city: "Gubeng, Surabaya", postalCode: "60281" },
  },
  intan: {
    displayName: "Mbak Intan",
    phone: "0812-0000-0104",
    address: { street: "Jl. Contoh No. 3", city: "Bogor Tengah, Bogor", postalCode: "16122" },
  },
  ratna: {
    displayName: "Bu Ratna",
    phone: "0812-0000-0105",
    address: { street: "Jl. Contoh No. 45", city: "Coblong, Bandung", postalCode: "40132" },
  },
  fajar: {
    displayName: "Fajar Nugroho",
    phone: "0812-0000-0106",
    address: { street: "Jl. Contoh No. 18", city: "Beji, Depok", postalCode: "16424" },
  },
  lia: {
    displayName: "Lia Kusuma",
    phone: "0812-0000-0107",
    address: { street: "Jl. Contoh No. 30", city: "Tangerang", postalCode: "15117" },
  },
  iseng: { displayName: "Pembeli Iseng", phone: "0812-0000-0108", address: null },
};

type SeedOrder = {
  customer: CustomerKey;
  status: "awaiting_payment" | "paid" | "shipped" | "delivered";
  hoursAgo: number;
  items: Record<string, number>;
  service: "reguler" | "instan";
  shippingCostIdr: number;
  discountPct?: number;
  // Penyedia simulasi menjawab sesuai nilai ini saat statusnya ditanyakan (skenario misi tagih).
  providerSaysPaid?: boolean;
};

// Dari yang paling lama. Umur dihitung dari saat toko demo dibuat, jadi "belum dibayar 26 jam" selalu benar.
export const ORDERS: SeedOrder[] = [
  { customer: "intan", status: "delivered", hoursAgo: 1_080, items: { "KTH-RBS-200": 2, "KTH-KTL-150": 1 }, service: "reguler", shippingCostIdr: 10_000 },
  { customer: "dimas", status: "delivered", hoursAgo: 912, items: { "KTH-HLM-200": 1, "KTH-GAR-250": 1 }, service: "reguler", shippingCostIdr: 10_000 },
  { customer: "intan", status: "delivered", hoursAgo: 792, items: { "KTH-CBR-1L": 1, "KTH-KTL-150": 1 }, service: "instan", shippingCostIdr: 18_000 },
  { customer: "ratna", status: "delivered", hoursAgo: 672, items: { "KTH-HMP-01": 1 }, service: "reguler", shippingCostIdr: 14_000 },
  { customer: "dimas", status: "delivered", hoursAgo: 576, items: { "KTH-HLM-200": 2 }, service: "reguler", shippingCostIdr: 10_000 },
  { customer: "intan", status: "delivered", hoursAgo: 480, items: { "KTH-CBR-1L": 2 }, service: "instan", shippingCostIdr: 18_000 },
  { customer: "sari", status: "delivered", hoursAgo: 360, items: { "KTH-PTG-200": 1, "KTH-FLT-100": 1 }, service: "reguler", shippingCostIdr: 12_000 },
  { customer: "dimas", status: "delivered", hoursAgo: 264, items: { "KTH-HLM-200": 3 }, service: "reguler", shippingCostIdr: 10_000, discountPct: 10 },
  { customer: "intan", status: "delivered", hoursAgo: 192, items: { "KTH-TMB-350": 1, "KTH-DRP-10": 1 }, service: "reguler", shippingCostIdr: 10_000 },
  { customer: "dimas", status: "shipped", hoursAgo: 60, items: { "KTH-HLM-200": 2, "KTH-SDH-SET": 1 }, service: "reguler", shippingCostIdr: 10_000 },
  { customer: "lia", status: "awaiting_payment", hoursAgo: 49, items: { "KTH-DRP-10": 1, "KTH-GAR-250": 1 }, service: "reguler", shippingCostIdr: 13_000, providerSaysPaid: true },
  { customer: "ratna", status: "awaiting_payment", hoursAgo: 30, items: { "KTH-PTG-200": 2 }, service: "reguler", shippingCostIdr: 14_000 },
  { customer: "intan", status: "shipped", hoursAgo: 28, items: { "KTH-RBS-200": 2 }, service: "reguler", shippingCostIdr: 10_000 },
  { customer: "fajar", status: "awaiting_payment", hoursAgo: 26, items: { "KTH-HLM-200": 1, "KTH-KTL-150": 2 }, service: "reguler", shippingCostIdr: 12_000 },
  { customer: "intan", status: "paid", hoursAgo: 3, items: { "KTH-CBR-1L": 2 }, service: "instan", shippingCostIdr: 18_000 },
];
