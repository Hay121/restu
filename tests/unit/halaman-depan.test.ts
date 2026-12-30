import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import PostponedPage from "@/app/tertunda/page";
import { CUSTOMERS, DEFAULT_MANDATE, ORDERS, PRODUCTS, STORE } from "@/db/seed/data";
import { DISCOUNT_SCENARIO } from "@/domain/demo/scenarios";
import { applyDiscount, formatRupiah } from "@/lib/money";
import { CHORES } from "@/ui/landing/chores";
import { CustomerPhone } from "@/ui/landing/customer-phone";
import { Playground } from "@/ui/landing/playground";
import { RequestNote } from "@/ui/landing/request-note";
import { CUSTOMER_SAYS, FORM, OWNER, restuSays, type Play } from "@/ui/landing/story";
import { TrailPaper } from "@/ui/landing/trail-paper";
import { usePlay } from "@/ui/landing/use-play";
import { SiteFooter } from "@/ui/site-footer";
import { openScreen, remembered } from "./live-view";
import { markupOf, textOf } from "./stage-view";

const address = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(address.query) }));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));
afterEach(() => {
  address.query = "";
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const showPostponed = async (alasan?: string) =>
  renderToStaticMarkup(await PostponedPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ alasan }) }));

describe("kolom Kode Juri di halaman depan", () => {
  it("mengirim kodenya ke rute yang sama dengan tombol Coba demo", () => {
    vi.stubEnv("HAS_JUDGE_CODE", "1");
    const html = markupOf(HomePage, {});
    expect(textOf(html)).toContain("Punya Kode Juri?");
    const form = html.match(/<form[^>]*>(?:(?!<\/form>).)*name="kode"/)?.[0];
    expect(form).toContain(`action="/api/demo/start"`);
    expect(form).toContain(`method="post"`);
  });

  it("tidak tampil selama kodenya belum dipasang", () => {
    vi.stubEnv("HAS_JUDGE_CODE", "");
    expect(markupOf(HomePage, {})).not.toContain("kode");
  });
});

describe("kenapa Restu dibuat", () => {
  it("angka BPS tampil bersama sumber yang bisa dibuka", () => {
    const html = markupOf(HomePage, {});
    expect(textOf(html)).toMatch(/94,76% dari perkiraan 4,40 juta usaha e-commerce memakai aplikasi pesan\. Sumber: BPS, Statistik E-Commerce 2024/);
    expect(html).toContain("https://www.bps.go.id/id/publication/2025/11/28/647323224ecc656c2933571b/statistik-e-commerce-2024.html");
  });

  it("daftarnya berisi dua belas pekerjaan, seperti yang disebut judulnya", () => {
    const html = markupOf(HomePage, {});
    expect(textOf(html)).toContain("Satu pesanan, dua belas pekerjaan.");
    const listed = [...html.matchAll(/<span class="coretan[^"]*">([^<]+)<\/span>/g)].map(([, chore]) => chore);
    expect(listed).toEqual(CHORES);
    expect(new Set(listed).size).toBe(12);
  });

  it("di Mode Presentasi, masalahnya juga menjadi kalimat pembuka videonya", () => {
    const opening = "94,76% usaha e-commerce di Indonesia berjualan lewat aplikasi pesan (BPS, 2024).";
    expect(textOf(markupOf(HomePage, {}))).not.toContain(opening);
    address.query = "presentasi=1";
    expect(textOf(markupOf(HomePage, {}))).toContain(opening);
  });
});

describe("apa bedanya Restu", () => {
  const section = () => textOf(markupOf(HomePage, {}).split('id="bedanya"')[1]!);

  it("permintaan yang sama dijawab tiga cara, dan hanya Restu yang bertanya ke pemiliknya", () => {
    const [, automatic = "", unlimited = "", restu = ""] = section().split(`Diskon ${FORM.value}% dong, Kak.`);
    expect(automatic).toContain("Pekerjaannya tetap menunggumu.");
    expect(unlimited).toContain("tanpa seizinmu.");
    expect(automatic + unlimited).not.toContain("pemiliknya");
    expect(restu).toMatch(/Kutanya pemiliknya dulu\. .*Beri diskon 15%\? .*Bisa 15%, Kak\./);
  });

  it("rupiahnya dihitung seperti di toko demo", () => {
    const price = (discountPct: number) => applyDiscount({ ...FORM, discountPct });
    expect(section()).toContain(`${formatRupiah(price(FORM.value).discountIdr)} lepas`);
    expect(section()).toContain(`Totalnya ${formatRupiah(price(15).totalIdr)}`);
  });

  it("disebut sebagai contoh, bukan kutipan dari produk lain", () => {
    expect(section()).toContain("Contoh untuk menjelaskan bedanya, bukan kutipan dari produk tertentu.");
  });
});

it.each([
  ["Tiga Cangkir", "Karya tim Tiga Cangkir untuk Tech League 2026"],
  ["", "Karya untuk Tech League 2026"],
])("nama tim di footer: %o", (name, sentence) => {
  vi.stubEnv("TEAM_NAME", name);
  expect(textOf(markupOf(SiteFooter, {}))).toContain(sentence);
});

describe("halaman /tertunda", () => {
  it.each([
    ["gangguan", true],
    ["batas", true],
    ["kode", false],
  ])("alasan %s: menawarkan tayangan ulang? %s", async (reason, hasTour) => {
    expect(await showPostponed(reason)).not.toContain("/tur"); // Fiturnya dimatikan.
    vi.stubEnv("HAS_TOUR", "1");
    expect((await showPostponed(reason)).includes(`href="/tur"`)).toBe(hasTour);
  });

  it.each([
    ["kode", "Kode Juri itu tidak cocok", true],
    ["kode-batas", "Terlalu banyak kode yang salah", false],
    ["batas", "Jatah toko demo dari jaringanmu habis", false],
    ["gangguan", "Toko demo belum bisa dibuat", false],
    [undefined, "Toko demo belum bisa dibuat", false],
    ["<b>asal</b>", "Toko demo belum bisa dibuat", false],
  ])("alasan %s: %s", async (reason, title, canRetryCode) => {
    const html = await showPostponed(reason);
    expect(textOf(html)).toContain(title);
    expect(html.includes(`name="kode"`)).toBe(canRetryCode);
    expect(textOf(html)).toContain("Coba demo");
  });
});

describe("nota yang bisa dimainkan di halaman depan", () => {
  const preferCalm = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }));
  beforeEach(() => preferCalm(false));
  const done: Play = { step: "done", percent: 15, isApproved: true };
  const show = (play: Play) => ({ chat: textOf(markupOf(CustomerPhone, { play })), trail: textOf(markupOf(TrailPaper, { play })) });

  it("pesan, harga, modal, ongkir, riwayat, dan batasnya sama dengan toko demo", () => {
    const halimun = PRODUCTS.find(({ name }) => name === FORM.items[0]?.name);
    expect(CUSTOMER_SAYS).toBe(DISCOUNT_SCENARIO.text);
    expect(FORM.items).toEqual([{ qty: 5, name: halimun?.name, totalIdr: 5 * halimun!.priceIdr }]);
    expect([FORM.subtotalIdr, FORM.costIdr]).toEqual([5 * halimun!.priceIdr, 5 * halimun!.costIdr]);
    expect([FORM.autoMax, FORM.max]).toEqual([DEFAULT_MANDATE.discount.auto_max_pct, DEFAULT_MANDATE.discount.hard_max_pct]);
    expect(OWNER.name).toBe(STORE.ownerName);
    const past = ORDERS.filter(({ customer }) => customer === "dimas");
    expect(past.map(({ shippingCostIdr }) => shippingCostIdr)).toEqual(past.map(() => FORM.shippingCostIdr));
    expect(show(done).trail).toContain(`${CUSTOMERS.dimas.displayName} pernah memesan ${past.length} kali`);
    expect(show(done).trail).toContain(`Ongkir ke ${CUSTOMERS.dimas.address?.postalCode}: reguler Rp10.000`);
  });

  it("mulai dari permintaan yang belum diputuskan", () => {
    const { html } = openScreen(Playground, {});
    const text = textOf(html());
    expect(text).toContain("Permisi, Dimas minta diskon 20%. Boleh?");
    expect(text).toContain("Setujui diskon 20%");
    expect(text).toContain("Rp350.000");
    expect(html()).not.toContain("Dicap");
    expect(text).not.toContain("Direstui");
  });

  it("total, potongan, dan tombolnya mengikuti mistar", () => {
    const actions = { onPercent: () => {}, onDecide: () => {}, onRestart: () => {}, onSeeReply: () => {} };
    const text = textOf(markupOf(RequestNote, { play: { step: "asking", percent: 15, isApproved: true }, isReplay: false, ...actions }));
    for (const part of ["Beri diskon 15% untuk pesanan KTH-1017", "-Rp63.750", "Rp371.250", "27,1%", "Setujui diskon 15%"]) expect(text).toContain(part);
  });

  it("menggeser mistar mengubah permintaannya, dan yang ditolak tetap permintaan aslinya", () => {
    const hook = remembered(() => {
      const results: ReturnType<typeof usePlay>[] = [];
      renderToStaticMarkup(createElement(() => void results.push(usePlay())));
      return results[0]!;
    });
    hook().setPercent(15);
    expect(hook().play).toEqual({ step: "asking", percent: 15, isApproved: true });
    hook().decide(true);
    expect(hook().play).toEqual({ step: "stamping", percent: 15, isApproved: true });
    hook().restart();
    hook().setPercent(15);
    hook().decide(false);
    expect(hook().play).toEqual({ step: "stamping", percent: 20, isApproved: false });
  });

  it.each([
    [8, "Kalau cuma 8%, aku boleh memutuskan sendiri."],
    [10, "Kalau cuma 10%, aku boleh memutuskan sendiri."],
    [15, "Jadi 15% untuk Dimas. Boleh?"],
    [20, "Permisi, Dimas minta diskon 20%. Boleh?"],
    [25, "25%? Lebih dari yang Dimas minta. Boleh?"],
  ])("pada %i%% Restu berkata: %s", (percent, sentence) => {
    expect(restuSays({ step: "asking", percent, isApproved: true })).toBe(sentence);
  });

  it("disetujui: capnya tercetak, dan bisa diulang dari awal", () => {
    const { html, press } = openScreen(Playground, {});
    press("Setujui diskon 20%");
    expect(html()).toContain("Dicap DIRESTUI oleh Rina, 16.41");
    expect(html()).toContain("animate-hentak"); // Kertasnya terhentak.
    expect(textOf(html())).not.toContain("Setujui diskon");
    press("Ulangi");
    expect(html()).not.toContain("Dicap");
    expect(textOf(html())).toContain("Setujui diskon 20%");
  });

  it("tanpa gerak: langsung ke hasilnya, dengan kalimat keputusan yang sama", () => {
    preferCalm(true);
    const { html, press } = openScreen(Playground, {});
    press("Tolak");
    expect(html()).toContain("Dicap DITOLAK oleh Rina, 16.41");
    expect(html()).not.toContain("animate-hentak");
    expect(textOf(html())).toContain("Ditolak. Restu akan menawarkan pilihan lain ke pelanggan.");
  });

  it("sesudah disetujui, pelanggan menerima nota dan tautan bayar, dan Jejaknya bertambah", () => {
    const { chat, trail } = show(done);
    expect(chat).toContain("Diskon 15% bisa kuberikan");
    expect(chat).toMatch(/Diskon 15% -Rp63\.750 Ongkir Rp10\.000 Total Rp371\.250/);
    expect(chat).toMatch(/Tautan bayar: Bayar\s+Rp371\.250/);
    expect(trail).toMatch(/Direstui Rina, 16\.41 Diskon 15% untuk\s+KTH-1017\s*\. Total jadi Rp371\.250 Otomatis/);
    expect(show({ ...done, step: "stamping" }).trail).not.toContain("Direstui");
  });

  it("sesudah ditolak, pelanggan ditawari harga yang berlaku", () => {
    const { chat, trail } = show({ step: "done", percent: 20, isApproved: false });
    expect(chat).toContain("belum bisa kuberikan");
    expect(chat).toMatch(/Ongkir Rp10\.000 Total Rp435\.000/);
    expect(chat).not.toContain("Bayar");
    expect(trail).toContain("Ditolak Rina, 16.41");
  });

  it("akhirnya mengajak mencoba yang sungguhan", () => {
    expect(restuSays(done)).toContain("Mau lihat aku bekerja sungguhan?");
  });
});
