import type { PgTransactionConfig } from "drizzle-orm/pg-core";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { env } from "../lib/env.ts";
import { connect } from "./connect.ts";

export type Tx = Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

type Pool = {
  sql: ReturnType<typeof connect>;
  db: PostgresJsDatabase;
  lastAnswerAt: number;
};

const MAX_CONNECTIONS = 5;

// Vercel membekukan fungsi yang menganggur. Koneksi yang ikut beku bisa sudah diputus dari
// seberang tanpa kita tahu, lalu kueri berikutnya menggantung. Karena itu kumpulan koneksi yang
// tidak dijawab basis data selama ini diganti baru. Transaksi di koneksi lama ikut dibatalkan,
// jadi setiap transaksi harus singkat: jangan memanggil LLM atau layanan luar di dalamnya.
const MAX_SILENCE_MS = 10_000;

// Disimpan di globalThis supaya muat ulang otomatis saat pengembangan tidak menumpuk koneksi.
const shared = globalThis as typeof globalThis & { restuPool?: Pool };

function currentPool(): Pool {
  const pool = shared.restuPool;
  if (pool && Date.now() - pool.lastAnswerAt < MAX_SILENCE_MS) return pool;

  void pool?.sql.end({ timeout: 0 });
  const sql = connect(env().DATABASE_URL, MAX_CONNECTIONS);
  shared.restuPool = { sql, db: drizzle({ client: sql }), lastAnswerAt: Date.now() };
  return shared.restuPool;
}

// Satu-satunya jalan ke basis data. Semuanya transaksi, karena di luar transaksi postgres.js
// bisa mengirim kueri beruntun sekaligus dan pooler Supabase mengembalikan jawaban yang tertukar.
export async function transaction<T>(run: (tx: Tx) => Promise<T>, config?: PgTransactionConfig): Promise<T> {
  const pool = currentPool();
  return pool.db.transaction((tx) => {
    pool.lastAnswerAt = Date.now(); // Perintah "begin" baru saja dijawab, jadi koneksinya hidup.
    return run(tx);
  }, config);
}

export async function closePool() {
  await shared.restuPool?.sql.end();
  shared.restuPool = undefined;
}
