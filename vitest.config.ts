import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: "tests/integration/setup.ts",
          // Kode yang diuji memakai basis data uji, bukan DATABASE_URL di .env.local.
          env: {
            APP_URL: "http://localhost:3000",
            DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
            SESSION_SECRET: "rahasia-sesi-khusus-tes-otomatis",
            INTERNAL_CRON_SECRET: "rahasia-cron-khusus-tes-otomatis",
            APPROVAL_HMAC_SECRET: "rahasia-restu-khusus-tes-otomatis",
          },
        },
      },
    ],
  },
});
