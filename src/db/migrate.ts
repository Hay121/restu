import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connect } from "./connect.ts";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

// ownerUrl: pemilik tabel, untuk mengubah susunan. appUrl: peran restu_app yang dipakai aplikasi.
type DatabaseUrls = { ownerUrl: string; appUrl: string };

export async function migrateDatabase({ ownerUrl, appUrl }: DatabaseUrls) {
  const problem = findUrlProblem({ ownerUrl, appUrl });
  if (problem) throw new Error(problem);

  const owner = connect(ownerUrl, 1);
  try {
    await migrate(drizzle({ client: owner }), { migrationsFolder: MIGRATIONS_FOLDER });
    await refuseSkippedMigrations(owner);

    const [role] = await owner`select rolcanlogin as can_login from pg_roles where rolname = 'restu_app'`;
    if (!role?.can_login) {
      // Kata sandinya diambil dari DATABASE_URL supaya tidak pernah tertulis di berkas migrasi.
      const password = decodeURIComponent(new URL(appUrl).password);
      const [command] = await owner`
        select format('alter role restu_app login password %L', ${password}::text) as text`;
      await owner.unsafe(command?.text);
      await waitUntilConnected(appUrl);
    } else if (!(await canConnect(appUrl))) {
      // Kata sandi yang sudah terpasang dipakai aplikasi yang sedang berjalan, jadi tidak boleh ditimpa.
      throw new Error(
        "Migrasi selesai, tetapi DATABASE_URL tidak bisa dipakai masuk. Periksa alamatnya, dan pakai kata sandi " +
          "restu_app yang sudah terpasang. Kata sandi itu tidak diubah.",
      );
    }
  } finally {
    await owner.end();
  }
}

// Pesannya tidak pernah memuat alamat, karena kata sandi ada di dalamnya.
export function findUrlProblem({ ownerUrl, appUrl }: DatabaseUrls): string | null {
  if (!URL.canParse(ownerUrl) || !URL.canParse(appUrl)) {
    return "DIRECT_DATABASE_URL dan DATABASE_URL harus berisi alamat lengkap. Tanda seperti / # ? di kata sandi merusak alamatnya.";
  }
  const { username, password } = new URL(appUrl);
  if (username.split(".")[0] !== "restu_app") return "DATABASE_URL harus memakai peran restu_app, bukan pemilik tabel.";
  if (password.includes("YOUR-")) return "Ganti [YOUR-PASSWORD] di DATABASE_URL dengan kata sandi baru buatan sendiri.";
  return null;
}

// Drizzle hanya menjalankan berkas yang tanggalnya lebih baru dari migrasi terakhir di basis data. Berkas yang dibuat
// lebih awal di cabang lain, tetapi digabungkan belakangan, dilewati tanpa pesan apa pun.
async function refuseSkippedMigrations(owner: ReturnType<typeof connect>) {
  const rows = await owner`select created_at from drizzle.__drizzle_migrations`;
  const applied = new Set(rows.map((row) => Number(row.created_at)));
  const files = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
  if (files.some((file) => !applied.has(file.folderMillis))) {
    throw new Error("Ada berkas migrasi yang dilewati karena tanggalnya terlalu lama. Buat ulang dengan pnpm db:generate.");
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

// Pooler Supabase butuh belasan detik untuk mengenali kata sandi yang baru dipasang.
async function waitUntilConnected(url: string) {
  for (const seconds of [0, 20, 20]) {
    await wait(seconds * 1000);
    if (await canConnect(url)) return;
  }
  throw new Error("Migrasi selesai, tetapi DATABASE_URL belum bisa dipakai. Periksa alamat, nama peran, dan sandinya.");
}
