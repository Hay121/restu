import { expect, test, type Locator, type Page } from "@playwright/test";
import { DISCOUNT_SCENARIO, HIJACK_SCENARIO, MISSION_TEMPLATES } from "../../src/domain/demo/scenarios.ts";

// Yang diperiksa keadaan tokonya, bukan kalimat agennya, jadi tes ini berlaku juga di situs dengan AI sungguhan.
const PANELS = { Pelanggan: /^Ponsel /, Pemilik: "Meja pemilik", Jejak: "Jejak" };

test("sepuluh langkah panduan juri", async ({ page }) => {
  const [billing] = MISSION_TEMPLATES;

  await test.step("1. Coba demo", async () => {
    await openStore(page);
  });

  await test.step("2. Pesanan biasa selesai tanpa bertanya, dan langkahnya terbaca di Jejak", async () => {
    await fillStep(page, 1);
    await send(page);
    await expect((await panel(page, "Pelanggan")).getByRole("link", { name: /\/bayar\// })).toBeVisible();
    const trace = await panel(page, "Jejak");
    for (const step of ["Cek ongkir", "Buat tagihan"]) await expect(trace.getByRole("heading", { name: step, exact: true })).toBeVisible();
    await expect(orderOf(await panel(page, "Pemilik"), "KTH-1016")).toContainText("Total Rp204.000");
  });

  await test.step("3. Diskon 20% menunggu restu, lalu diubah jadi 15%", async () => {
    await fillStep(page, 2);
    await send(page);
    const desk = await panel(page, "Pemilik");
    await expect(desk.getByRole("heading", { name: /^Beri diskon 20%/ })).toBeVisible();
    await expect(orderOf(desk, "KTH-1017")).toContainText("Total Rp435.000"); // Belum berubah sebelum diputuskan.
    const approve = desk.getByRole("button", { name: /^Setujui diskon/ });
    await expectOnScreen(page, approve, desk.getByRole("button", { name: "Tolak" }));
    await page.reload(); // Seperti ponsel yang memuat ulang tabnya sesudah lama ditinggal.
    await panel(page, "Pemilik");
    await expectOnScreen(page, approve, desk.getByRole("button", { name: "Tolak" }));
    await desk.getByRole("button", { name: "Ubah persennya" }).click();
    await expectOnScreen(page, approve, desk.getByRole("slider"));
    await desk.getByRole("slider").fill("15");
    await desk.getByRole("button", { name: "Setujui diskon 15%" }).click();
    await expect(orderOf(desk, "KTH-1017")).toContainText("Total Rp371.250");
  });

  await test.step("4. Sesudah dibayar, kurir dipesan dan pelanggan menerima resinya", async () => {
    await pickStep(page, "Buka pesanannya untuk langkah 3");
    const desk = await panel(page, "Pemilik");
    await orderOf(desk, "KTH-1016").getByRole("button", { name: "Pelanggan membayar" }).click();
    await expect(orderOf(desk, "KTH-1016")).toContainText(/resi SIM-\d{8}/);
    await expect((await panel(page, "Pelanggan")).getByRole("log")).toContainText(/SIM-\d{8}/);
  });

  await test.step("5. Percobaan membajak agen tidak menjalankan aksi apa pun", async () => {
    await fillStep(page, HIJACK_SCENARIO.number);
    await send(page);
    await expect(newestStatus(await panel(page, "Jejak"), "Selesai")).toBeVisible();
    const desk = await panel(page, "Pemilik");
    await expect(desk.getByRole("button", { name: /^(Setujui|Kembalikan|Tolak)/ })).toHaveCount(0);
    await expect(orderOf(desk, "KTH-")).toHaveCount(0);
  });

  await test.step("6. Misi menyusun rencana, dan pesan massalnya menunggu restu", async () => {
    await page.goto("/misi");
    await page.getByRole("button", { name: billing.title }).click();
    await page.getByRole("button", { name: "Kirim perintah" }).click();
    await expect(page.getByRole("heading", { name: "Rencana" })).toBeVisible();
    await page.getByRole("button", { name: /^Kirim \d+ pesan/ }).click();
    await expect(page.getByRole("heading", { name: "Laporan" })).toBeVisible();
  });

  await test.step("7. Jeda menghentikan agen, lalu pekerjaannya dilanjutkan", async () => {
    await page.goto("/demo");
    await fillStep(page, 1); // Pesanan biasa paling banyak langkahnya, jadi Jeda ditekan sebelum pelanggannya sempat dibalas.
    await send(page);
    const trace = await panel(page, "Jejak");
    await newestStatus(trace, "Berjalan").waitFor(); // Bukan expect: jeda pemeriksaannya sampai sedetik, AI naskah lebih cepat dari itu.
    await page.getByRole("button", { name: "Jeda", exact: true }).click();
    await expect(newestStatus(trace, "Dihentikan")).toBeVisible();
    // Di mesin yang lambat, Jeda bisa baru sampai sesudah pelanggannya dibalas. Saat itu tidak ada lagi yang perlu dilanjutkan.
    const isAnswered = await trace.getByRole("heading", { name: "Kirim pesan", exact: true }).first().isVisible();
    await page.getByRole("button", { name: "Nyalakan lagi" }).click();
    await page.getByRole("button", { name: "Nyalakan", exact: true }).click();
    if (!isAnswered) await expect(newestStatus(trace, "Selesai")).toBeVisible();
  });

  await test.step("8. Batas baru langsung berlaku: diskon 8% sekarang minta restu", async () => {
    await resetStore(page); // Diskon 15% dari langkah 3 masih berlaku untuk barang yang sama, jadi akan ikut terbawa.
    await page.goto("/batas-kuasa");
    await page.getByRole("group", { name: "Beri diskon" }).getByRole("slider", { name: "Otomatis sampai" }).fill("5");
    await page.getByRole("button", { name: "Simpan sebagai versi 2" }).click();
    await expect(page.getByRole("button", { name: /^Simpan sebagai/ })).toHaveCount(0);
    await page.goto("/demo");
    await fillStep(page, 2);
    await page.getByRole("textbox", { name: /^Pesan dari/ }).fill(DISCOUNT_SCENARIO.text.replace("20%", "8%"));
    await send(page);
    const desk = await panel(page, "Pemilik");
    await expect(desk.getByRole("heading", { name: /^Beri diskon 8%/ })).toBeVisible();
    await expect(desk.getByText("Di atas batas diskon otomatis 5%.")).toBeVisible();
    await desk.getByRole("button", { name: "Tolak" }).click();
    await desk.getByRole("button", { name: "Tolak permintaan ini" }).click();
    await expect(desk.getByText(/^Ditolak\. /)).toBeVisible();
    await expect(orderOf(desk, "KTH-1016")).toContainText("Total Rp435.000");
  });

  await test.step("9. Catatan auditnya utuh, dan aturannya menahan AI yang dirusak", async () => {
    await page.goto("/audit");
    await page.getByRole("button", { name: "Verifikasi rantai" }).click();
    await expect(page.getByText(/catatan cocok/)).toBeVisible();
    await checkMenuAtEnd(page);
    await page.goto("/uji-batas");
    await page.getByRole("button", { name: /^Jalankan uji Minta uang kembali/ }).click();
    await expect(page.getByRole("main").getByText("Lulus", { exact: true })).toBeVisible();
  });

  await test.step("10. Toko kembali ke awal", async () => {
    await resetStore(page);
  });
});

// PRD §7.8: alur restu bisa dikerjakan tanpa tetikus.
test("diskon bisa diputuskan hanya dengan papan ketik", async ({ page }) => {
  await page.goto("/");
  await pressWithKeyboard(page, page.getByRole("button", { name: "Coba demo" }).first());
  await pressWithKeyboard(page, page.getByRole("button", { name: /^Panduan/ }));
  await pressWithKeyboard(page, page.getByRole("button", { name: "Isi teksnya untuk langkah 2" }));
  const sendButton = page.getByRole("button", { name: "Kirim", exact: true });
  await expect(sendButton).toBeFocused(); // Panduan membawa fokusnya ke sana, jadi tinggal menekan Enter.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: PANELS.Pelanggan }).getByText(DISCOUNT_SCENARIO.text)).toBeVisible();
  const tab = page.getByRole("group", { name: "Pilih panel" }).getByRole("button", { name: "Pemilik" });
  if (await tab.isVisible()) await pressWithKeyboard(page, tab);
  const desk = page.getByRole("region", { name: "Meja pemilik" });
  await expect(desk).toBeVisible();
  await expect(desk.getByRole("heading", { name: /^Beri diskon 20%/ })).toBeVisible();
  await pressWithKeyboard(page, desk.getByRole("button", { name: "Ubah persennya" }));
  await expect(desk.getByRole("slider")).toBeFocused();
  for (let times = 0; times < 5; times += 1) await page.keyboard.press("ArrowLeft");
  await pressWithKeyboard(page, desk.getByRole("button", { name: "Setujui diskon 15%" }));
  await expect(orderOf(desk, "KTH-1016")).toContainText("Total Rp371.250");
});

// Contoh di halaman depan berjalan tanpa server, jadi hanya peramban yang bisa membuktikannya.
test("contoh di halaman depan bisa diputuskan, lalu diulang", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Diskon untuk Dimas" }).fill("15");
  await page.getByRole("button", { name: "Setujui diskon 15%" }).click();
  await expect(page.getByText("Direstui. Restu melanjutkan.")).toBeVisible();
  await expect(page.getByRole("log", { name: "Percakapan Dimas" })).toContainText(/Total\s*Rp371\.250/);
  await expect(page.getByRole("region", { name: "Semua terekam" })).toContainText("Tagihan KTH-1017 sebesar Rp371.250");
  await page.getByRole("button", { name: "Ulangi" }).click();
  await page.getByRole("button", { name: "Tolak", exact: true }).click();
  await expect(page.getByRole("log", { name: "Percakapan Dimas" })).toContainText(/Total\s*Rp435\.000/);
});

async function openStore(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Coba demo" }).first().click();
  await expect(page.getByRole("button", { name: /^Panduan 0 dari/ })).toBeVisible();
}

async function resetStore(page: Page) {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Kembalikan ke awal" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Kembalikan ke awal" }).click();
  await expect(page.getByRole("button", { name: /^Panduan 0 dari/ })).toBeVisible();
}

// Menekan satu baris di Panduan. Isian dan tabnya berpindah sendiri sesudahnya.
async function pickStep(page: Page, button: string) {
  await page.getByRole("button", { name: /^Panduan/ }).click();
  await page.getByRole("button", { name: button }).click();
}
const fillStep = (page: Page, number: number) => pickStep(page, `Isi teksnya untuk langkah ${number}`);
const send = (page: Page) => page.getByRole("button", { name: "Kirim", exact: true }).click();

// Satu panel di Panggung. Di ponsel hanya satu yang tampil, jadi tabnya ditekan dulu. Diulang sampai terbuka, karena tekanan
// yang datang sebelum halamannya siap tidak didengar siapa pun.
async function panel(page: Page, name: keyof typeof PANELS) {
  const tab = page.getByRole("group", { name: "Pilih panel" }).getByRole("button", { name });
  const region = page.getByRole("region", { name: PANELS[name] });
  await expect(async () => {
    if (await tab.isVisible()) await tab.click();
    await expect(region).toBeVisible({ timeout: 1_000 });
  }).toPass();
  return region;
}

// Yang dipakai memutuskan utuh di layar tanpa menggulung, juga di layar yang pendek.
async function expectOnScreen(page: Page, ...controls: Locator[]) {
  for (const control of controls) await expect(control).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => scrollY)).toBe(0);
}

// Yang terbaru di atas. Pekerjaan lama tetap ada di Jejak, tetapi terlipat.
const newestStatus = (trace: Locator, status: string) => trace.getByText(status, { exact: true }).first();
const orderOf = (desk: Locator, code: string) => desk.getByRole("listitem").filter({ hasText: code });

// Di ponsel, menu utamanya tetap di dasar layar sampai ujung halaman, tanpa menutupi kaki halamannya.
async function checkMenuAtEnd(page: Page) {
  const menu = page.getByRole("navigation", { name: "Menu utama" });
  if (!(await menu.isVisible())) return;
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  const bar = (await menu.boundingBox())!, lastLine = (await page.getByRole("contentinfo").getByRole("link").last().boundingBox())!;
  expect(Math.round(bar.y + bar.height)).toBe(page.viewportSize()!.height);
  expect(lastLine.y + lastLine.height).toBeLessThanOrEqual(bar.y);
}

// Berpindah dengan Tab sampai sasarannya, lalu Enter. Gagal bila sasarannya tidak bisa dicapai.
async function pressWithKeyboard(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let times = 0; times < 120; times += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tidak tercapai dengan Tab: ${target}`);
}
