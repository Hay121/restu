// Memeriksa konfigurasi tanpa menyalakan aplikasi. Dipakai juga sebelum build di Vercel,
// supaya deploy yang konfigurasinya salah gagal di awal dan versi lama tetap hidup.
import { existsSync } from "node:fs";
import { parseEnv } from "../src/lib/env.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

try {
  const { warnings } = parseEnv(process.env);
  for (const warning of warnings) console.warn(`Peringatan: ${warning}`);
  console.log("Konfigurasi lengkap.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
