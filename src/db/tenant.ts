import { sql } from "drizzle-orm";
import { transaction, type Tx } from "./client.ts";

export type { Tx };

// Semua data toko dibaca dan diubah lewat sini. RLS membandingkan tenant_id setiap baris
// dengan nilai yang dipasang di awal transaksi.
export const withTenant = <T>(tenantId: string, run: (tx: Tx) => Promise<T>): Promise<T> => transaction(inTenant(tenantId, run));

// Untuk merakit satu layar dari beberapa kueri. Semuanya melihat keadaan pada saat yang sama. Tanpa ini, run yang mulai
// di antara dua kueri membuat layar bertentangan dengan dirinya sendiri: belum ada run, tetapi pesannya sudah diambil.
export const readTenant = <T>(tenantId: string, read: (tx: Tx) => Promise<T>): Promise<T> =>
  transaction(inTenant(tenantId, read), { isolationLevel: "repeatable read", accessMode: "read only" });

const inTenant =
  <T>(tenantId: string, run: (tx: Tx) => Promise<T>) =>
  async (tx: Tx) => {
    // true: nilainya hanya berlaku di transaksi ini, tidak terbawa ke pemakai koneksi berikutnya.
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return run(tx);
  };

// Untuk hal yang bukan milik satu toko, misalnya batas laju. Data toko tampak kosong di sini.
export function withoutTenant<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
  return transaction(run);
}
