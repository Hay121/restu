import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";
import GlobalError from "@/app/global-error";
import HomePage from "@/app/page";
import PostponedPage from "@/app/tertunda/page";
import { readDemoVideo } from "@/lib/demo-video";
import { ServiceStatus } from "@/ui/service-status";
import { markupOf, textOf } from "./stage-view";

const ID = "a1B2c3D4e5_";
afterEach(() => vi.unstubAllEnvs());

describe("alamat di DEMO_VIDEO_URL", () => {
  it.each([
    ["tautan bagikan", `https://youtu.be/${ID}?si=xyz`],
    ["halaman tonton", `https://www.youtube.com/watch?v=${ID}&t=12s`],
    ["halaman tonton di ponsel", `https://m.youtube.com/watch?app=desktop&v=${ID}`],
    ["alamat sematan", `https://www.youtube.com/embed/${ID}`],
  ])("YouTube (%s) diputar di halaman, lewat alamat yang tidak memasang cookie", (_, url) => {
    const player = { tag: "iframe", src: `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0` };
    expect(readDemoVideo(url)).toEqual({ url, siteName: "YouTube", player });
  });

  it("berkas video diputar oleh peramban sendiri", () => {
    const url = "https://berkas.example/restu/demo.MP4?versi=2";
    expect(readDemoVideo(url)).toEqual({ url, siteName: "berkas.example", player: { tag: "video", src: url } });
  });

  // Google Drive tidak punya panduan resmi untuk disematkan, jadi videonya dibuka di sana.
  it.each([
    ["https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing", "drive.google.com"],
    ["https://www.youtube.com/playlist?list=PL123", "www.youtube.com"],
    [`https://youtube.com.situs-lain.example/watch?v=${ID}`, "youtube.com.situs-lain.example"],
    [`https://situs.example/?dari=https://youtu.be/${ID}`, "situs.example"],
    ["https://situs.example/putar?berkas=demo.mp4", "situs.example"],
  ])("%s hanya menjadi tautan", (url, siteName) => {
    expect(readDemoVideo(url)).toEqual({ url, siteName, player: null });
  });

  it("kosong berarti belum ada video", () => {
    expect([readDemoVideo(undefined), readDemoVideo("")]).toEqual([null, null]);
  });
});

describe("video di halaman depan", () => {
  const show = (url: string) => {
    vi.stubEnv("DEMO_VIDEO_URL", url);
    return markupOf(HomePage, {});
  };

  it("belum memuat apa pun dari YouTube, dan sampulnya tautan biasa bila JavaScript mati", () => {
    const html = show(`https://youtu.be/${ID}`);
    expect(html).toContain(`href="https://youtu.be/${ID}"`);
    expect(html).not.toMatch(/<iframe|<video|<img|youtube-nocookie/);
    expect(textOf(html)).toContain("Dimuat dari YouTube sesudah ditekan");
  });

  it("yang hanya bisa ditonton di situsnya mengatakan begitu", () => {
    expect(textOf(show("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view"))).toContain("Dibuka di drive.google.com");
  });

  it("tidak tampil sama sekali selama belum diisi", () => {
    expect(textOf(show("")).toLowerCase()).not.toContain("video");
  });
});

describe("saat demonya tidak bisa dibuka", () => {
  const error = new Error("rincian yang tidak boleh tampil");
  const down = { database: "gagal", isolation: "tidak diketahui", llm: "tidak diketahui", payments: "simulasi", shipping: "simulasi" } as const;
  const health = { status: "gangguan", checks: down, llm: { lastAnswerAt: null, quotaUsedPct: null } } as const;
  const searchParams = Promise.resolve({ alasan: "gangguan" });

  it.each([
    ["/tertunda", async () => renderToStaticMarkup(await PostponedPage({ params: Promise.resolve({}), searchParams }))],
    ["halaman galat", async () => markupOf(ErrorPage, { error, retry: () => {} })],
    ["halaman galat pengganti layout", async () => markupOf(GlobalError, { error, retry: () => {} })],
    ["/status", async () => markupOf(ServiceStatus, { health, checkedAt: new Date() })],
  ])("%s menautkan videonya, dan hanya bila videonya ada", async (_, show) => {
    vi.stubEnv("DEMO_VIDEO_URL", `https://youtu.be/${ID}`);
    expect(await show()).toContain(`href="https://youtu.be/${ID}"`);
    vi.stubEnv("DEMO_VIDEO_URL", "");
    expect(textOf(await show()).toLowerCase()).not.toContain("video");
  });

  it("halaman galat tidak menampilkan isi galatnya", () => {
    expect(markupOf(ErrorPage, { error, retry: () => {} })).not.toContain(error.message);
    expect(markupOf(GlobalError, { error, retry: () => {} })).not.toContain(error.message);
  });

  // Halaman bawaan Next berbahasa Inggris, dan elemen <style>-nya diblokir CSP.
  it("kalau layout-nya sendiri yang gagal, penggantinya halaman utuh dengan pesan yang sama", () => {
    const html = markupOf(GlobalError, { error, retry: () => {} });
    expect(html).toMatch(/^<html lang="id"/);
    expect(html).toContain("<title>Halaman ini belum bisa dibuka | Restu</title>");
    expect(html).toContain(markupOf(ErrorPage, { error, retry: () => {} }));
    expect(html).not.toContain("<style");
  });
});
