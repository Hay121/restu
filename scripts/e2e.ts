// Menjalankan tests/e2e terhadap aplikasi yang sedang berjalan.
//   pnpm test:e2e                                         http://localhost:3000
//   pnpm test:e2e https://alamat-situs --project=ponsel   satu ukuran layar saja
// Tiap ukuran layar membuat dua toko demo, sedangkan satu alamat IP hanya boleh membuat lima per jam. Di laptop, naikkan dulu
// DEMO_SANDBOX_PER_IP_PER_HOUR. Di situs dengan LLM_MODE=live, satu ukuran memakai kira-kira 50 permintaan dari jatah AI.
import { spawnSync } from "node:child_process";

const [first = "", ...others] = process.argv.slice(2);
const hasAddress = /^https?:/.test(first);
const E2E_URL = hasAddress ? new URL(first).origin : "http://localhost:3000";
const options = hasAddress ? others : [first, ...others].filter(Boolean);
const { status } = spawnSync(process.execPath, ["node_modules/@playwright/test/cli.js", "test", ...options], { stdio: "inherit", env: { ...process.env, E2E_URL } });
process.exitCode = status ?? 1;
