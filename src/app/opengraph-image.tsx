import { ImageResponse } from "next/og";

// Gambar yang tampil saat tautan Restu dibagikan di chat, dibuat sekali saat build. Fonnya yang ikut terpasang bersama
// Next, jadi tidak ada yang diunduh. Fon itu tidak punya huruf tebal, jadi hurufnya diberi garis tepi.
export const alt = "Restu, agen AI yang mengurus pesanan toko chat dan selalu minta restu untuk keputusan penting";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Warna yang sama dengan globals.css. Pembuat gambarnya tidak membaca berkas gaya.
const KERTAS = "#faf7f2", PERMUKAAN = "#ffffff", GARIS = "#e6dfd3", TINTA = "#1b2433", TINTA_2 = "#55606f", RESTU = "#0b7a5b";
const bold = (width: number, color = TINTA) => ({ color, WebkitTextStroke: `${width}px ${color}` });

export default function ShareImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: 72, background: KERTAS }}>
        <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 48, ...bold(1.5) }}>
            <svg width="64" height="64" viewBox="0 0 32 32" fill="none" stroke={RESTU}>
              <circle cx="16" cy="16" r="14" strokeWidth="2.5" />
              <path d="m10 16.5 4.2 4.2L22.5 12" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Restu
          </div>
          <div style={{ marginTop: 40, fontSize: 60, lineHeight: 1.15, letterSpacing: -1, textWrap: "balance", ...bold(2) }}>Agen AI toko chat yang selalu minta restu</div>
          <div style={{ marginTop: 28, fontSize: 30, lineHeight: 1.4, color: TINTA_2 }}>Pesanan biasa ia urus sendiri. Keputusan penting tetap di tanganmu.</div>
        </div>

        <div style={{ position: "relative", display: "flex", flexDirection: "column", width: 420, padding: "36px 36px 132px", borderRadius: 24, border: `2px solid ${GARIS}`, background: PERMUKAAN }}>
          <div style={{ fontSize: 34, lineHeight: 1.3, ...bold(1) }}>Restu minta izin: beri diskon 20% untuk Dimas</div>
          <div style={{ marginTop: 16, fontSize: 26, lineHeight: 1.4, color: TINTA_2 }}>Dari Rp425.000 menjadi Rp340.000. Batas otomatismu 10%.</div>
          <div style={{ position: "absolute", right: 28, bottom: -30, display: "flex", padding: 4, borderRadius: 16, border: `3px solid ${RESTU}`, background: PERMUKAAN, transform: "rotate(-8deg)" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "10px 24px", borderRadius: 10, border: `3px solid ${RESTU}` }}>
              <div style={{ fontSize: 40, letterSpacing: 2, ...bold(2, RESTU) }}>DIRESTUI</div>
              <div style={{ fontSize: 22, color: RESTU }}>Rina, 14.02 WIB</div>
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
