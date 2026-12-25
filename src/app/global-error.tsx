"use client";

import ErrorPage from "./error";
import "./globals.css";

// Dipakai saat layout-nya sendiri yang gagal, jadi <html> dan gayanya dibawa sendiri. Hurufnya bawaan sistem karena Jakarta dipasang layout.
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="id" style={{ fontFamily: "system-ui, sans-serif" }}>
      <body>
        <title>Halaman ini belum bisa dibuka | Restu</title>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
