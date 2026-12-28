import { defineConfig } from "@playwright/test";

// Dijalankan lewat `pnpm test:e2e [alamat]` terhadap aplikasi yang sudah berjalan, di laptop maupun di produksi.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 10 * 60_000, // Dengan AI sungguhan satu giliran agen bisa belasan detik.
  expect: { timeout: 90_000 },
  workers: 2,
  fullyParallel: true,
  reporter: process.env.CI ? [["list"], ["github"]] : "list", // Di GitHub, sebab gagalnya juga tampil di ringkasan CI.
  use: {
    baseURL: process.env.E2E_URL,
    channel: "msedge", // Sudah terpasang di Windows dan di mesin CI GitHub, jadi tidak ada peramban yang diunduh.
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    actionTimeout: 15_000,
    screenshot: "only-on-failure",
  },
  // Tingginya yang tersisa di antara bilah peramban, bukan tinggi layarnya.
  projects: [
    { name: "ponsel", use: { viewport: { width: 360, height: 664 }, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { viewport: { width: 1280, height: 660 } } },
  ],
});
