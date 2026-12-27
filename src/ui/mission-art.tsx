import type { ReactNode } from "react";
import type { MISSION_TEMPLATES } from "@/domain/demo/scenarios";

type Title = (typeof MISSION_TEMPLATES)[number]["title"];

// Gambar contoh perintahnya, sekeluarga dengan gambar barang (src/ui/art/product-art.tsx): 64 satuan, kakinya di garis 56.
export const MissionArt = ({ title, className }: { title: Title; className: string }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden>
    {ART[title]}
  </svg>
);

const ART: Record<Title, ReactNode> = {
  // Amplop berisi nota tagihan, dengan uangnya.
  "Tagih pesanan yang belum dibayar": (
    <>
      <path d="M5 27 31 9l26 18z" fill="#b38c5e" />
      <path d="M19 6h30v36H19z" fill="#f7c6ce" transform="rotate(5 34 24)" />
      <path d="M14 6h30v38H14z" fill="#eaf5f2" />
      <path d="M38 6h6v38h-6z" fill="#cfe2dc" />
      <path d="M19 13h13M19 19.500h19M19 26h15" stroke="#9db5af" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M5 27v26a3 3 0 0 0 3 3h46a3 3 0 0 0 3-3V27L31 45z" fill="#dcbb91" />
      <path d="M5 55.300 26 41.500l5 3.500 5-3.500 21 13.800a3 3 0 0 1-3 .7H8a3 3 0 0 1-3-.7z" fill="#c9a273" />
      <circle cx="51" cy="47" r="10" fill="#e9b44c" />
      <path d="M51 37a10 10 0 0 1 0 20c4-2 6-6 6-10s-2-8-6-10z" fill="#c98f28" />
      <path d="M48 51.500v-9h3a2.600 2.600 0 0 1 0 5.200h-3m3.300 0 2.500 3.800" fill="none" stroke="#7a4b12" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // Buku kas dengan batang penjualannya.
  "Rekap penjualan hari ini": (
    <>
      <path d="M10 8h38a4 4 0 0 1 4 4v40a4 4 0 0 1-4 4H10z" fill="#a2506a" />
      <path d="M45 8h3a4 4 0 0 1 4 4v40a4 4 0 0 1-4 4h-3z" fill="#823f55" />
      <path d="M7 8h7v48H7z" fill="#6d3347" />
      <path d="M4.500 16h5M4.500 25h5M4.500 34h5M4.500 43h5" stroke="#cfd5db" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M19 15h27v34H19z" fill="#fffefa" />
      <path d="M22 44h21" stroke="#0c2a26" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M23 33h4v10h-4zM29 27h4v16h-4zM35 30h4v13h-4z" fill="#a9c6c2" />
      <path d="M39 20h4v23h-4z" fill="#2f575b" />
      <g transform="translate(-2.5 0) rotate(24 55 40)">
        <path d="M52 21h6v26h-6z" fill="#f2a20c" />
        <path d="M56 21h2v26h-2z" fill="#cf8705" />
        <path d="M52 47h6l-3 7z" fill="#f3e6d3" />
        <path d="M54 51.600h2l-1 2.400z" fill="#0c2a26" />
        <path d="M52 17.500a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2V21h-6z" fill="#c2584c" />
      </g>
    </>
  ),
  // Lembar stok di belakang kardus yang sedang diisi.
  "Perbarui stok dari berkas CSV": (
    <>
      <path d="M32 5h27v37H32z" fill="#eaf5f2" />
      <path d="M32 5h27v8H32z" fill="#2f575b" />
      <path d="M32 20.500h27M32 28h27M41 13v29M50 13v29" stroke="#a9c6c2" strokeWidth="1.7" />
      <path d="M43 24.300h4M52 24.300h4M52 16.800h4M43 16.800h4M34.500 16.800h4M34.500 24.300h4" stroke="#0c2a26" strokeWidth="2" strokeLinecap="round" />
      <path d="M14 14h12l1.500 22h-15z" fill="#a2506a" />
      <path d="M13.600 20h12.800l.6 9H13z" fill="#fdf3dc" />
      <path d="M29 20h7v3c0 1.400 2.500 2.300 2.500 5v8h-12v-8c0-2.700 2.500-3.600 2.500-5z" fill="#b8651f" />
      <path d="M6 31 1 24l-1 6.500L6 37zM44 31l6-7 1.500 6.500L44 37z" fill="#dcbb91" />
      <path d="M5 31h40v22a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="#c9a273" />
      <path d="M37 31h8v22a3 3 0 0 1-3 3h-5z" fill="#b38c5e" />
      <path d="M5 31h40v4.500H5z" fill="#dcbb91" />
      <path d="M21 31h7v11h-7z" fill="#f2e2c8" />
    </>
  ),
};
