import type { DemoVideo } from "./demo-video.ts";

// Header keamanan untuk semua halaman dan rute, dipasang next.config.ts. Alasan tiap pilihan ada di docs/adr/0009.
export function securityHeaders({ isDevelopment, video = null }: { isDevelopment: boolean; video?: DemoVideo | null }) {
  const policy = {
    "default-src": ["'none'"],
    // `next dev` masih menyisipkan satu skrip dan memakai eval untuk pesan galatnya. Hasil `next build` tidak.
    "script-src": ["'self'", ...(isDevelopment ? ["'unsafe-inline'", "'unsafe-eval'"] : [])],
    "style-src": ["'self'", ...(isDevelopment ? ["'unsafe-inline'"] : [])],
    // Untuk atribut style="" dari server, misalnya lebar penggaris di Batas Kuasa. Elemen <style> tetap ditolak.
    "style-src-attr": ["'unsafe-inline'"],
    "img-src": ["'self'"],
    "font-src": ["'self'"],
    "connect-src": ["'self'"],
    "form-action": ["'self'"],
    "base-uri": ["'none'"],
    "frame-ancestors": ["'none'"],
    // Hanya alamat pemutar video demo, dan hanya bila DEMO_VIDEO_URL diisi.
    ...(video?.player && { [video.player.tag === "iframe" ? "frame-src" : "media-src"]: [new URL(video.player.src).origin] }),
  };
  return [
    { key: "Content-Security-Policy", value: Object.entries(policy).map(([name, sources]) => [name, ...sources].join(" ")).join("; ") },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Bukan no-referrer: dengan itu peramban mengirim "Origin: null" di formulir, dan semua rute tulis menolaknya.
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" }, // Untuk peramban lama yang belum mengenal frame-ancestors.
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  ];
}
