import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

// Dari .env.local hanya alamat basis data uji yang diambil, supaya hasil tes tidak bergantung pada isi lainnya.
if (existsSync(".env.local")) {
  const local = parseEnv(readFileSync(".env.local", "utf8"));
  process.env.TEST_DATABASE_URL ??= local.TEST_DATABASE_URL ?? "";
  process.env.TEST_DIRECT_DATABASE_URL ??= local.TEST_DIRECT_DATABASE_URL ?? "";
}

const secrets = {
  SESSION_SECRET: "rahasia-sesi-khusus-tes-otomatis",
  INTERNAL_CRON_SECRET: "rahasia-cron-khusus-tes-otomatis",
  APPROVAL_HMAC_SECRET: "rahasia-restu-khusus-tes-otomatis",
};

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          testTimeout: 30_000, // Ada yang menjalankan skrip atau memuat seluruh kode agen. Di mesin yang sibuk itu lebih dari 5 detik.
          env: {
            ...secrets,
            APP_URL: "https://restu.example.com",
            DATABASE_URL: "postgres://restu_app:tidak-dipakai@localhost/tidak-dipakai",
          },
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: "tests/integration/setup.ts",
          testTimeout: 300_000, // Satu tes bisa bolak-balik seribu kali lebih ke basis data uji yang jauh.
          maxWorkers: 6, // Tiap pekerja memakai sampai dua koneksi pemilik tabel, dan Session pooler Supabase gratis memberi 15.
          sequence: { groupOrder: 1 }, // Dijalankan sesudah tes unit. Vitest memintanya karena jumlah pekerjanya berbeda.
          env: { ...secrets, APP_URL: "http://localhost:3000", DATABASE_URL: process.env.TEST_DATABASE_URL ?? "", LLM_FAKE_TURN_MS: "0" },
        },
      },
    ],
  },
});
