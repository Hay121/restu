import { afterEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import { readDemoVideo } from "@/lib/demo-video";
import { markupOf, textOf } from "./stage-view";

const ID = "a1B2c3D4e5_";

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
    ["https://situs.example/putar?berkas=demo.mp4", "situs.example"],
  ])("%s hanya menjadi tautan", (url, siteName) => {
    expect(readDemoVideo(url)).toEqual({ url, siteName, player: null });
  });

  it("kosong berarti belum ada video", () => {
    expect([readDemoVideo(undefined), readDemoVideo("")]).toEqual([null, null]);
  });
});

describe("video di halaman depan", () => {
  afterEach(() => vi.unstubAllEnvs());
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
