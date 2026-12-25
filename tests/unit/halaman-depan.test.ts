import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import PostponedPage from "@/app/tertunda/page";
import { SiteFooter } from "@/ui/site-footer";
import { markupOf, textOf } from "./stage-view";

const address = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(address.query) }));
afterEach(() => {
  address.query = "";
  vi.unstubAllEnvs();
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

it("angka BPS hanya tampil di Mode Presentasi, beserta sumbernya", () => {
  expect(markupOf(HomePage, {})).not.toContain("94,76%");
  address.query = "presentasi=1";
  expect(textOf(markupOf(HomePage, {}))).toContain("94,76% usaha e-commerce di Indonesia berjualan lewat aplikasi pesan (BPS, 2024).");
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
