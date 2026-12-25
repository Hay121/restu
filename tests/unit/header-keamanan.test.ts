import { expect, it, vi } from "vitest";
import { readDemoVideo } from "@/lib/demo-video";
import { securityHeaders } from "@/lib/security-headers";
import nextConfig from "../../next.config";

type Header = { key: string; value: string };
const valueOf = (headers: Header[], name: string) => headers.find(({ key }) => key === name)?.value;
const policyOf = (headers: Header[]) =>
  Object.fromEntries(
    (valueOf(headers, "Content-Security-Policy") ?? "").split("; ").map((directive) => {
      const [name = "", ...sources] = directive.split(" ");
      return [name, sources.join(" ")];
    }),
  );
const production = securityHeaders({ isDevelopment: false });

it("header keamanan dipasang di semua halaman dan rute", async () => {
  const rules = (await nextConfig.headers?.()) ?? [];
  expect(rules.map(({ source }) => source)).toEqual(["/:path*"]);
  expect(rules[0]?.headers).toEqual(production);
});

it("judul dan ikon ditunggu untuk semua peramban, supaya Next tidak menyisipkan skrip pemindah ikon", () => {
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
  expect(nextConfig.htmlLimitedBots?.test(chrome)).toBe(true);
});

it("di versi yang dipasang, skrip dan sumber lain hanya boleh dari situs sendiri", () => {
  expect(policyOf(production)).toEqual({
    "default-src": "'none'",
    "script-src": "'self'",
    "style-src": "'self'",
    "style-src-attr": "'unsafe-inline'",
    "img-src": "'self'",
    "font-src": "'self'",
    "connect-src": "'self'",
    "form-action": "'self'",
    "base-uri": "'none'",
    "frame-ancestors": "'none'",
  });
});

it.each([
  ["YouTube", "https://youtu.be/a1B2c3D4e5_", { "frame-src": "https://www.youtube-nocookie.com" }],
  ["berkas video", "https://berkas.example/demo.mp4", { "media-src": "https://berkas.example" }],
  ["tautan biasa", "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view", {}],
])("video demo dari %s hanya membuka satu alamat itu", (_, url, added) => {
  const policy = policyOf(securityHeaders({ isDevelopment: false, video: readDemoVideo(url) }));
  expect(policy).toEqual({ ...policyOf(production), ...added });
});

it("alamat videonya diambil dari DEMO_VIDEO_URL saat build", async () => {
  vi.stubEnv("DEMO_VIDEO_URL", "https://youtu.be/a1B2c3D4e5_");
  vi.resetModules();
  const { default: config } = await import("../../next.config");
  vi.unstubAllEnvs();
  const [rule] = (await config.headers?.()) ?? [];
  expect(policyOf(rule?.headers ?? [])["frame-src"]).toBe("https://www.youtube-nocookie.com");
});

it("jenis berkas, asal rujukan, bingkai, dan izin perangkat juga dibatasi", () => {
  expect(valueOf(production, "X-Content-Type-Options")).toBe("nosniff");
  expect(valueOf(production, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  expect(valueOf(production, "X-Frame-Options")).toBe("DENY");
  expect(valueOf(production, "Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()");
});

it("hanya next dev yang boleh memakai skrip sisipan dan eval", () => {
  const development = policyOf(securityHeaders({ isDevelopment: true }));
  expect(development["script-src"]).toBe("'self' 'unsafe-inline' 'unsafe-eval'");
  expect(development["style-src"]).toBe("'self' 'unsafe-inline'");
  expect(development["default-src"]).toBe("'none'");
});
