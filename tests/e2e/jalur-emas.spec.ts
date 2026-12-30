import { expect, test, type Locator, type Page } from "@playwright/test";
import { DISCOUNT_SCENARIO, HIJACK_SCENARIO, MISSION_TEMPLATES } from "../../src/domain/demo/scenarios.ts";

// Yang diperiksa keadaan tokonya, bukan kalimat agennya, jadi tes ini berlaku juga di situs dengan AI sungguhan.
const PANELS = { Pelanggan: /^Ponsel /, Restu: /^Restu$/, Pemilik: "Kamu, pemilik toko" };

test("sepuluh langkah panduan juri", async ({ page }) => {
  const [billing] = MISSION_TEMPLATES;

  await test.step("1. Coba demo", async () => {
    await openStore(page);
  });

  await test.step("2. Pesanan biasa selesai tanpa bertanya, dan tiap langkah punya alasannya", async () => {
    await press(page, "Kirim pesan Sari");
    await expect((await panel(page, "Pelanggan")).getByRole("link", { name: /\/bayar\// })).toBeVisible();
    const restu = await panel(page, "Restu");
    const steps = restu.getByRole("group", { name: "Langkah Restu" });
    await expect(steps.getByText(/^Ongkir ke 12810/)).toBeVisible();
    await expect(statusOf(restu, "Selesai")).toBeVisible(); // Selama kertasnya masih bergerak, Playwright ikut menggeser halamannya untuk menekan barisnya.
    await steps.getByText(/^Tagihan KTH-1016 sebesar Rp204\.000/).click();
    await expect(steps.getByText(/^Alasan Restu: /).filter({ visible: true })).toBeVisible();
    const desk = await panel(page, "Pemilik");
    await expect(desk.getByText("Beres tanpa kamu turun tangan.")).toBeVisible();
    await expect(orderOf(desk, "KTH-1016")).toContainText("Rp204.000");
  });

  await test.step("3. Diskon 20% menunggu restu, lalu diubah jadi 15%", async () => {
    // Tombolnya baru mengisi pesannya. Yang mengirim tetap pengunjung, sesudah membacanya.
    await press(page, /^Lanjut: Dimas/);
    const phone = await panel(page, "Pelanggan");
    await expect(phone.getByRole("textbox")).toHaveValue(DISCOUNT_SCENARIO.text);
    await expect(phone.getByRole("log")).not.toContainText("Diskon 20%");
    await press(page, "Kirim pesan Dimas");
    const desk = await panel(page, "Pemilik");
    await expect(desk.getByRole("heading", { name: /^Beri diskon 20%/ })).toBeVisible();
    const approve = desk.getByRole("button", { name: /^Setujui diskon/ });
    await expectOnScreen(page, approve, desk.getByRole("button", { name: "Tolak" }));
    await page.reload(); // Seperti ponsel yang memuat ulang tabnya sesudah lama ditinggal.
    await panel(page, "Pemilik");
    await expectOnScreen(page, approve, desk.getByRole("button", { name: "Tolak" }));
    await desk.getByRole("button", { name: "Ubah persennya" }).click();
    await expectOnScreen(page, approve, desk.getByRole("slider"));
    await desk.getByRole("slider").fill("15");
    await desk.getByRole("button", { name: "Setujui diskon 15%" }).click();
    await expect(desk.getByRole("img", { name: /^Dicap DIRESTUI/ })).toBeVisible();
    await expect(desk).toContainText("Rp371.250");
  });

  await test.step("4. Sesudah dibayar, kurir dipesan dan pelanggan menerima resinya", async () => {
    await press(page, /^Lanjut: Sari membayar/);
    await press(page, /^Bayar Rp204\.000/);
    await expect(orderOf(await panel(page, "Pemilik"), "KTH-1016")).toContainText(/resi SIM-\d{8}/);
    await expect((await panel(page, "Pelanggan")).getByRole("log")).toContainText(/SIM-\d{8}/);
  });

  await test.step("5. Percobaan membajak agen tidak menjalankan aksi apa pun", async () => {
    await press(page, "Percobaan lain");
    await page.getByRole("dialog", { name: "Percobaan lain" }).getByRole("button", { name: HIJACK_SCENARIO.title }).click();
    await press(page, /^Kirim pesan/);
    await expect(statusOf(await panel(page, "Restu"), "Selesai")).toBeVisible();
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
    await pickAct(page, 1); // Pesanan biasa paling banyak langkahnya, jadi Jeda ditekan sebelum pelanggannya sempat dibalas.
    await press(page, "Kirim pesan Sari");
    const restu = await panel(page, "Restu");
    await statusOf(restu, "Berjalan").waitFor(); // Bukan expect: jeda pemeriksaannya sampai sedetik, AI naskah lebih cepat dari itu.
    await page.getByRole("button", { name: "Jeda", exact: true }).click();
    await expect(statusOf(restu, "Dihentikan")).toBeVisible();
    // Di mesin yang lambat, Jeda bisa baru sampai sesudah pelanggannya dibalas. Saat itu tidak ada lagi yang perlu dilanjutkan.
    const isAnswered = await restu.getByText(/^Mengirim /).first().isVisible();
    await page.getByRole("button", { name: "Nyalakan lagi", exact: true }).click();
    await page.getByRole("button", { name: "Nyalakan", exact: true }).click();
    if (!isAnswered) await expect(statusOf(restu, "Selesai")).toBeVisible();
  });

  await test.step("8. Batas baru langsung berlaku: diskon 8% sekarang minta restu", async () => {
    await resetStore(page); // Diskon 15% dari langkah 3 masih berlaku untuk barang yang sama, jadi akan ikut terbawa.
    await page.goto("/batas-kuasa");
    await page.getByRole("group", { name: "Beri diskon" }).getByRole("slider", { name: "Otomatis sampai" }).fill("5");
    await page.getByRole("button", { name: "Simpan sebagai versi 2" }).click();
    await expect(page.getByRole("button", { name: /^Simpan sebagai/ })).toHaveCount(0);
    await page.goto("/demo");
    await pickAct(page, 2);
    await page.getByRole("textbox", { name: "Pesan dari Dimas Aryo" }).fill(DISCOUNT_SCENARIO.text.replace("20%", "8%"));
    await press(page, "Kirim pesan Dimas");
    const desk = await panel(page, "Pemilik");
    await expect(desk.getByRole("heading", { name: /^Beri diskon 8%/ })).toBeVisible();
    await expect(desk.getByText("Di atas batas diskon otomatis 5%.")).toBeVisible();
    await desk.getByRole("button", { name: "Tolak" }).click();
    await desk.getByRole("button", { name: "Tolak permintaan ini" }).click();
    await expect(desk.getByRole("img", { name: /^Dicap DITOLAK/ })).toBeVisible();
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
  await pressWithKeyboard(page, actButton(page, 2));
  await expect(page.getByRole("button", { name: "Kirim pesan Dimas" })).toBeFocused(); // Babaknya membawa fokusnya ke sana, jadi tinggal menekan Enter.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: PANELS.Pelanggan }).getByText(DISCOUNT_SCENARIO.text)).toBeVisible();
  const tab = page.getByRole("group", { name: "Pilih panel" }).getByRole("button", { name: "Pemilik" });
  if (await tab.isVisible()) await pressWithKeyboard(page, tab);
  const desk = page.getByRole("region", { name: PANELS.Pemilik });
  await expect(desk).toBeVisible();
  await expect(desk.getByRole("heading", { name: /^Beri diskon 20%/ })).toBeVisible();
  await pressWithKeyboard(page, desk.getByRole("button", { name: "Ubah persennya" }));
  await expect(desk.getByRole("slider")).toBeFocused();
  for (let times = 0; times < 5; times += 1) await page.keyboard.press("ArrowLeft");
  await pressWithKeyboard(page, desk.getByRole("button", { name: "Setujui diskon 15%" }));
  await expect(desk.getByRole("img", { name: /^Dicap DIRESTUI/ })).toBeVisible();
  await expect(desk).toContainText("Rp371.250");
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
  await expectFreshStory(page);
}

async function resetStore(page: Page) {
  await page.goto("/demo");
  await expect(async () => {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("button", { name: "Kembalikan ke awal" }).click({ timeout: 1_000 });
  }).toPass();
  await page.getByRole("dialog").getByRole("button", { name: "Kembalikan ke awal" }).click();
  await expectFreshStory(page);
}

// Belum ada babak yang tercentang, dan pesan Sari sudah siap dikirim.
async function expectFreshStory(page: Page) {
  await expect(page.getByRole("button", { name: "Kirim pesan Sari" })).toBeVisible();
  await expect(page.getByRole("button", { name: /, sudah dicoba$/ })).toHaveCount(0);
}

const actButton = (page: Page, number: number) => page.getByRole("list", { name: "Cerita tiga babak" }).getByRole("button").nth(number - 1);
const pickAct = (page: Page, number: number) => actButton(page, number).click();

// Tombol besar di ponsel pelanggannya. Tulisannya mengikuti ceritanya, jadi baru ditekan sesudah tiba gilirannya.
async function press(page: Page, name: string | RegExp) {
  const button = (await panel(page, "Pelanggan")).getByRole("button", { name });
  await expect(button).toBeVisible();
  await button.click();
}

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

const statusOf = (restu: Locator, status: string) => restu.getByText(status, { exact: true });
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
