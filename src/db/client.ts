import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { env } from "../lib/env.ts";
import { connect } from "./connect.ts";

export type Tx = Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

type Pool = {
  sql: ReturnType<typeof connect>;
  db: PostgresJsDatabase;
  active: number;
  lastUsedAt: number;
};

const MAX_CONNECTIONS = 5;

// Vercel membekukan fungsi yang menganggur. Koneksi yang ikut beku bisa sudah diputus dari
// seberang tanpa kita tahu, lalu kueri berikutnya menggantung. Karena itu kumpulan koneksi
// yang menganggur lebih lama dari ini diganti baru.
const MAX_IDLE_MS = 10_000;

// Disimpan di globalThis supaya muat ulang otomatis saat pengembangan tidak menumpuk koneksi.
const shared = globalThis as typeof globalThis & { restuPool?: Pool };

function currentPool(): Pool {
  const pool = shared.restuPool;
  if (pool && (pool.active > 0 || Date.now() - pool.lastUsedAt < MAX_IDLE_MS)) return pool;

  void pool?.sql.end({ timeout: 0 });
  const sql = connect(env().DATABASE_URL, MAX_CONNECTIONS);
  shared.restuPool = { sql, db: drizzle({ client: sql }), active: 0, lastUsedAt: Date.now() };
  return shared.restuPool;
}

// Satu-satunya jalan ke basis data. Semuanya transaksi, karena di luar transaksi postgres.js
// bisa mengirim kueri beruntun sekaligus dan pooler Supabase mengembalikan jawaban yang tertukar.
export async function transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
  const pool = currentPool();
  pool.active += 1;
  try {
    return await pool.db.transaction(run);
  } finally {
    pool.active -= 1;
    pool.lastUsedAt = Date.now();
  }
}

export async function closePool() {
  await shared.restuPool?.sql.end();
  shared.restuPool = undefined;
}
