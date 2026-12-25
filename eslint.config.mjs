import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Aturan ketergantungan dari AGENTS.md yang dijaga mesin.
const noDirectDatabase = {
  group: ["**/db/client*", "**/db/connect*", "**/db/migrate*", "postgres", "drizzle-orm/postgres-js*"],
  message: "Pakai withTenant atau withoutTenant dari src/db/tenant.ts.",
};
const noAgent = {
  group: ["**/agent/**"],
  message: "Aturan toko (domain) tidak boleh bergantung pada agen.",
};
const noDeciding = {
  group: ["**/approvals/*", "**/mandate/*", "**/runtime/control*", "**/runtime/telegram*", "**/store/pause*", "**/customers/block*", "**/trust/*", "**/notes/*"],
  message: "Tool tidak boleh memutuskan restu, mengubah Batas Kuasa atau Catatan Pemilik, menjeda atau menyalakan agen, atau memblokir pelanggan (INV-09). Tombol itu hanya untuk pemilik.",
};
const forbid = (...patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  { files: ["src/**/*.{ts,tsx}"], ignores: ["src/db/**"], rules: forbid(noDirectDatabase) },
  { files: ["src/domain/**/*.ts"], rules: forbid(noDirectDatabase, noAgent) },
  { files: ["src/agent/tools/**/*.ts"], rules: forbid(noDirectDatabase, noDeciding) },
  // Galat mentah bisa memuat data pelanggan, jadi hanya logger.ts yang boleh mencatatnya. env.ts hanya menyebut nama variabel.
  { files: ["src/**/*.{ts,tsx}"], ignores: ["src/lib/logger.ts", "src/lib/env.ts"], rules: { "no-console": "error" } },
]);

export default eslintConfig;
