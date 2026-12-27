import type { OrderStatus } from "@/domain/orders/list";

export type OrderGroup = {
  title: string;
  tab: string;
  statuses: [OrderStatus, ...OrderStatus[]]; // Yang pertama menjadi alamat tabnya.
  empty: string;
};

// Pesanan dikelompokkan menurut siapa yang harus berbuat sesuatu. Yang dikerjakan pemilik sendiri selalu paling dulu.
export const PACKING: OrderGroup = {
  title: "Perlu dikemas",
  tab: "Perlu dikemas",
  statuses: ["paid", "processing"],
  empty: "Tidak ada yang perlu dikemas. Pesanan yang sudah dibayar muncul di sini.",
};
export const FINISHED: OrderGroup = { title: "Selesai", tab: "Selesai", statuses: ["delivered", "cancelled", "refunded"], empty: "Belum ada pesanan yang selesai." };
export const ORDER_GROUPS: OrderGroup[] = [
  PACKING,
  { title: "Belum dibayar", tab: "Belum dibayar", statuses: ["awaiting_payment", "draft"], empty: "Semua pesanan sudah dibayar." },
  { title: "Sedang dikirim", tab: "Dikirim", statuses: ["shipped"], empty: "Tidak ada paket yang sedang di jalan." },
  FINISHED,
];

export const hrefOf = ({ statuses: [first] }: OrderGroup) => `/pesanan?status=${first}`;

// Alamatnya boleh menyebut status mana pun, misalnya dari nota Hari ini di Beranda. Yang tidak dikenal berarti semuanya.
export const groupOf = (status: unknown) => ORDER_GROUPS.find(({ statuses }) => (statuses as unknown[]).includes(status)) ?? null;

export const countIn = ({ statuses }: OrderGroup, totals: { status: OrderStatus; total: number }[]) =>
  totals.reduce((sum, { status, total }) => (statuses.includes(status) ? sum + total : sum), 0);
