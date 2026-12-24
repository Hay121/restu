// Menjalankan migrasi dan menyiapkan peran aplikasi.
//   node scripts/migrate.ts                 memakai .env.local
//   node scripts/migrate.ts .env.produksi   memakai berkas lain
import { migrateDatabase } from "../src/db/migrate.ts";

const envFile = process.argv[2] ?? ".env.local";
process.loadEnvFile(envFile);

const { DIRECT_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl } = process.env;
if (!ownerUrl || !appUrl) {
  console.error(`DIRECT_DATABASE_URL dan DATABASE_URL harus diisi di ${envFile}.`);
  process.exit(1);
}

console.log(`Basis data: ${new URL(ownerUrl).host}`);
await migrateDatabase({ ownerUrl, appUrl });
console.log("Migrasi selesai. Aplikasi bisa masuk sebagai restu_app.");
