import { defineConfig } from "drizzle-kit";

// Hanya dipakai untuk membuat berkas migrasi. Migrasi dijalankan oleh scripts/migrate.ts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
});
