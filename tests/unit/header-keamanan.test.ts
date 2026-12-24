import { expect, it } from "vitest";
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
