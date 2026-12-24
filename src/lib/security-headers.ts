/** Header keamanan untuk semua halaman dan rute, dipasang oleh `next.config.ts`. Alasan tiap pilihan ada di docs/adr/0009. */
export function securityHeaders({ isDevelopment }: { isDevelopment: boolean }) {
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
