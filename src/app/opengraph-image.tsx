import { ImageResponse } from "next/og";
import { FORM, OWNER, replyTo } from "@/ui/landing/story";

// Gambar yang tampil saat tautan Restu dibagikan di chat, dibuat sekali saat build. Fonnya yang ikut terpasang bersama
// Next, jadi tidak ada yang diunduh. Fon itu tidak punya huruf tebal, jadi hurufnya diberi garis tepi.
export const alt = "Restu, agen AI yang mengurus pesanan toko chat dan menunggu cap pemilik untuk keputusan penting";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Warna yang sama dengan globals.css. Pembuat gambarnya tidak membaca berkas gaya.
const MEJA = "#63baab", KERTAS = "#fffefa", TINTA = "#0c2a26", TINTA_2 = "#48625d", GARIS = "#bfdbd5", TUNGGU = "#f2a20c", RESTU = "#0b7a5b", SALINAN = "#f7c6ce", ARSIP = "#f6e6a0";
const bold = (width: number, color = TINTA) => ({ color, WebkitTextStroke: `${width}px ${color}` });
const row = { display: "flex", justifyContent: "space-between", alignItems: "center" } as const;
const NOTE = replyTo({ step: "done", percent: FORM.value, isApproved: true }); // Angkanya sama dengan nota di halaman depan.

export default function ShareImage() {
  return new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", background: MEJA }}>
        <div style={{ position: "absolute", left: 60, top: 54, width: 600, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 44, ...bold(1.8) }}>
            <svg width="58" height="58" viewBox="0 0 32 32" fill="none" stroke={TINTA}>
              <circle cx="16" cy="16" r="14" fill={KERTAS} strokeWidth="2.6" />
              <path d="m10 16.5 4.2 4.2L22.5 12" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Restu
          </div>
          <div style={{ marginTop: 34, display: "flex", flexDirection: "column", fontSize: 62, lineHeight: 1.1, letterSpacing: -2, ...bold(3) }}>
            <span>Pesanan chat</span>
            <span>diurus Restu.</span>
            <span>Keputusan penting</span>
            <span>menunggu capmu.</span>
          </div>
          <div style={{ marginTop: 30, width: 420, fontSize: 28, lineHeight: 1.35, ...bold(0.4) }}>Agen AI untuk toko yang berjualan lewat chat</div>
        </div>
        <Note />
        <Figure />
      </div>
    ),
    size,
  );
}

const Sheet = ({ color, shift }: { color: string; shift: number }) => (
  <div style={{ position: "absolute", left: shift, top: shift, width: 390, height: 484, background: color, boxShadow: "2px 4px 8px rgba(12, 42, 38, 0.2)" }} />
);

// Nota rangkap tiga yang sudah dicap pemiliknya.
const Note = () => (
  <div style={{ position: "absolute", left: 758, top: 68, width: 390, height: 484, display: "flex", transform: "rotate(2deg)" }}>
    <Sheet color={ARSIP} shift={14} />
    <Sheet color={SALINAN} shift={7} />
    <Sheet color={KERTAS} shift={0} />
    <div style={{ position: "absolute", left: 0, top: 0, width: 390, display: "flex", flexDirection: "column" }}>
      <div style={{ height: 58, padding: "0 26px", display: "flex", alignItems: "center", background: TUNGGU, fontSize: 26, ...bold(1.1) }}>Minta restu</div>
      <div style={{ padding: "18px 26px", display: "flex", flexDirection: "column", fontSize: 24, color: TINTA }}>
        <div style={{ fontSize: 28, ...bold(1.2) }}>{`Diskon ${FORM.value}% untuk Dimas`}</div>
        <div style={{ margin: "12px 0 6px", padding: "9px 0", display: "flex", flexDirection: "column", gap: 5, borderTop: `2px solid ${GARIS}`, borderBottom: `2px solid ${GARIS}` }}>
          {NOTE.lines.map(({ label, amount }) => (
            <div key={label} style={row}>
              <span>{label}</span>
              <span>{amount}</span>
            </div>
          ))}
        </div>
        <div style={row}>
          <span style={{ color: TINTA_2 }}>Total</span>
          <span style={{ fontSize: 56, letterSpacing: -2, ...bold(2.6) }}>{NOTE.total}</span>
        </div>
      </div>
    </div>
    <div style={{ position: "absolute", left: 62, top: 330, width: 274, height: 126, display: "flex", padding: 6, borderRadius: 18, border: `8px solid ${RESTU}`, transform: "rotate(-8deg)" }}>
      <div style={{ flexGrow: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", borderRadius: 7, border: `3px solid ${RESTU}` }}>
        <div style={{ fontSize: 48, lineHeight: 1, ...bold(3, RESTU) }}>DIRESTUI</div>
        <div style={{ marginTop: 8, fontSize: 21, lineHeight: 1, ...bold(0.8, RESTU) }}>{`${OWNER.name}, ${OWNER.time}`}</div>
      </div>
    </div>
  </div>
);

// Sosok Restu yang sama dengan src/ui/art/restu.tsx. Pembuat gambarnya tidak mengenal <text> di dalam svg, jadi namanya
// ditulis di atasnya.
const Figure = () => (
  <div style={{ position: "absolute", left: 556, top: 218, width: 258, height: 366, display: "flex" }}>
    <svg width="258" height="366" viewBox="0 0 200 284">
      <ellipse cx="106" cy="273" rx="94" ry="10" fill={TINTA} opacity="0.3" />
      <path d="M100 102c33 0 47 17 54 43 7 27 12 53 15 81H31c3-28 8-54 15-81 7-26 21-43 54-43z" fill="#1d4d45" />
      <path d="M100 102c33 0 47 17 54 43 7 27 12 53 15 81h-33c4-46-5-92-36-124z" fill="#153b35" />
      <path d="m78 154 9-46M122 154l-9-46" stroke={KERTAS} strokeWidth="7" />
      <path d="M73 150h54c3 0 5 2 5.500 5l7.500 71H60l7.500-71c.500-3 2.500-5 5.500-5z" fill={KERTAS} />
      <path d="M119 150h8c3 0 5 2 5.500 5l7.500 71h-15c0-28-2-52-6-76z" fill="#dcebe6" />
      <path d="M79 197h42v10c0 5-3 8-8 8H87c-5 0-8-3-8-8z" fill={SALINAN} />
      <rect x="75" y="161" width="50" height="22" rx="4" fill={TINTA} />
      <path d="m85 100 15 15-12 15-12-21zM115 100l-15 15 12 15 12-21z" fill={KERTAS} />
      <circle cx="100" cy="60" r="47" fill="#e0a568" />
      <path d="M133 27a47 47 0 0 1-66 66c40 6 71-26 66-66z" fill="#c78746" />
      <path d="M65 47c4-10 11-17 21-20" fill="none" stroke="#fbe0bb" strokeWidth="7" strokeLinecap="round" />
      <g fill="none" stroke={TINTA} strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M79 65c3-7 11-7 14 0M109 65c3-7 11-7 14 0" />
        <path d="M89 76c4 9 20 9 24 0z" fill={TINTA} />
      </g>
      <g transform="rotate(24 146 30)">
        <path d="M141 4h9v52h-9z" fill={SALINAN} />
        <path d="M141 4V-.5a3.500 3.500 0 0 1 3.500-3.500h2a3.500 3.500 0 0 1 3.500 3.500V4z" fill="#7a4a6b" />
        <path d="M141 56h9l-4.500 12z" fill="#fbe0bb" />
      </g>
      <rect x="10" y="224" width="180" height="34" rx="8" fill="#c78746" />
      <rect x="10" y="224" width="180" height="13" rx="6.5" fill="#eabb83" />
      <path d="M18 257h164v14a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3z" fill={TINTA} />
    </svg>
    <div style={{ position: "absolute", left: 97, top: 207, width: 64, height: 29, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, ...bold(0.9, KERTAS) }}>Restu</div>
  </div>
);
