import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connect } from "./connect.ts";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

// ownerUrl: pemilik tabel, untuk mengubah susunan. appUrl: peran restu_app yang dipakai aplikasi.
export async function migrateDatabase({ ownerUrl, appUrl }: { ownerUrl: string; appUrl: string }) {
  const owner = connect(ownerUrl, 1);
  try {
    await migrate(drizzle({ client: owner }), { migrationsFolder: MIGRATIONS_FOLDER });

    const [role] = await owner`select rolcanlogin as can_login from pg_roles where rolname = 'restu_app'`;
    if (!role?.can_login || !(await canConnect(appUrl))) {
      // Kata sandinya diambil dari DATABASE_URL supaya tidak pernah tertulis di berkas migrasi.
      const password = decodeURIComponent(new URL(appUrl).password);
      const [command] = await owner`
        select format('alter role restu_app login password %L', ${password}::text) as text`;
      await owner.unsafe(command?.text);
      await waitUntilConnected(appUrl);
    }
  } finally {
    await owner.end();
  }
}

async function canConnect(url: string): Promise<boolean> {
  const app = connect(url, 1);
  try {
    await app`select 1 from tenants limit 1`;
    return true;
  } catch {
    return false;
  } finally {
    await app.end();
  }
}

// Pooler Supabase butuh belasan detik untuk mengenali kata sandi yang baru diganti.
async function waitUntilConnected(url: string) {
  for (const seconds of [0, 20, 20]) {
    await wait(seconds * 1000);
    if (await canConnect(url)) return;
  }
  throw new Error("Migrasi selesai, tetapi DATABASE_URL belum bisa dipakai. Periksa alamat, nama peran, dan sandinya.");
}
