import type { ReactNode } from "react";

export type StepKind = "draft" | "paid" | "packing" | "courier" | "home" | "cancelled" | "refunded";

// Gambar tiap tahap pesanan, sekeluarga dengan gambar barangnya (src/ui/art/product-art.tsx): 64 satuan, kakinya di garis 56.
export const StepArt = ({ kind, className }: { kind: StepKind; className: string }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden>
    {ART[kind]}
  </svg>
);

const Banknote = () => (
  <>
    <path d="M12 23h44v25H12z" fill="#a2708a" transform="rotate(-6 34 36)" />
    <path d="M8 27h46v26H8z" fill="#7a4a6b" />
    <path d="M11 30h40v20H11z" fill="none" stroke="#e6cbd9" strokeWidth="1.4" />
    <circle cx="31" cy="40" r="7.5" fill="#e6cbd9" />
    <path d="M27.6 43.8v-7.6h2.6a2.2 2.2 0 0 1 0 4.4h-2.6m2.8 0 2 3.2m1.6 2v-6.2m0 1.6a1.9 1.9 0 1 1 0 2.4" fill="none" stroke="#7a4a6b" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </>
);

const ART: Record<StepKind, ReactNode> = {
  draft: (
    <>
      <path d="M13 8h32v48H13z" fill="#fff" />
      <path d="M39 8h6v48h-6z" fill="#e4ece9" />
      <path d="M19 18h14M19 26h20M19 34h17M19 42h12" stroke="#9db5af" strokeWidth="2.6" strokeLinecap="round" />
      <g transform="rotate(38 47 38)">
        <path d="M44 19h7v28h-7z" fill="#dd9152" />
        <path d="M48.6 19H51v28h-2.4z" fill="#b8743c" />
        <path d="M44 47h7l-3.5 7z" fill="#f3e6d3" />
        <path d="M46.3 51.6h2.4l-1.2 2.4z" fill="#0c2a26" />
        <path d="M44 14.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2V19h-7z" fill="#a2506a" />
      </g>
    </>
  ),
  paid: <Banknote />,
  packing: (
    <>
      <path d="M12 25h40v10H12z" fill="#8c6a42" />
      <path d="M21 13h11l1.6 18H19.4z" fill="#3f6f73" />
      <path d="M20.6 18h12l.8 8H19.8z" fill="#eef4f1" />
      <path d="M36 11.5h7V15c0 1.5 3 2.6 3 6v12H33V21c0-3.4 3-4.5 3-6z" fill="#b8651f" />
      <path d="M33 22.5h13v6H33z" fill="#fdf3dc" />
      <path d="M12 25 4 18.5l-1.5 6.5 9.5 6zM52 25l8-6.5 1.5 6.5-9.5 6z" fill="#dcbb91" />
      <path d="M10 30h44v23a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" fill="#c9a273" />
      <path d="M46 30h8v23a3 3 0 0 1-3 3h-5z" fill="#b38c5e" />
      <path d="M10 30h44v4.5H10z" fill="#dcbb91" />
      <path d="M17 41h16v9H17z" fill="#f7c6ce" />
      <path d="M20 44h10M20 47h6" stroke="#0c2a26" strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),
  courier: (
    <>
      <path d="M6 14h21v19H6z" fill="#c9a273" />
      <path d="M21 14h6v19h-6z" fill="#b38c5e" />
      <path d="M13.5 14h5v7h-5z" fill="#f2e2c8" />
      <path d="M8 34h23l3 5h7l5.5-15h5" stroke="#1d4d45" strokeWidth="4" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M8 34h23l4 7h7l3.5-9.5c5 1.5 8.5 6 9 12.5h-6a7.5 7.5 0 0 0-15 1H23a8 8 0 0 0-15.5-1.5C5 40.5 5.5 36 8 34z" fill="#2f575b" />
      <path d="M26 30.5h9a2.5 2.5 0 0 1 0 5h-9z" fill="#0c2a26" />
      <path d="M46 20.5h6.5a2.5 2.5 0 0 1 0 5H48z" fill="#e9b44c" />
      <circle cx="15.5" cy="48" r="8" fill="#0c2a26" />
      <circle cx="15.5" cy="48" r="3.3" fill="#d9e6ea" />
      <circle cx="49" cy="48" r="8" fill="#0c2a26" />
      <circle cx="49" cy="48" r="3.3" fill="#d9e6ea" />
    </>
  ),
  home: (
    <>
      <path d="M44 12h6v12h-6z" fill="#8c6a42" />
      <path d="M11 28h42v28H11z" fill="#fbf1df" />
      <path d="M44 28h9v28h-9z" fill="#eadfcb" />
      <path d="M32 7 5 29.5h54z" fill="#c2584c" />
      <path d="M32 7 59 29.5H48L30 9z" fill="#a8433d" />
      <path d="M17 36h12v20H17z" fill="#2f575b" />
      <circle cx="26" cy="46.5" r="1.3" fill="#e9b44c" />
      <path d="M34 35h8v8h-8z" fill="#a9c6c2" />
      <path d="M33 46h17v10H33z" fill="#c9a273" />
      <path d="M45 46h5v10h-5z" fill="#b38c5e" />
      <path d="M39 46h4v4h-4z" fill="#f2e2c8" />
    </>
  ),
  cancelled: (
    <>
      <path d="M13 8h32l-4 11 5 9-6 8 3 7H13z" fill="#fff" />
      <path d="M19 17h16M19 25h18M19 33h12" stroke="#9db5af" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M13 48h29l5 8H13z" fill="#e4ece9" />
    </>
  ),
  refunded: (
    <>
      <Banknote />
      <path d="M45 20a13 13 0 0 0-22-5" stroke="#0c2a26" strokeWidth="3.6" fill="none" strokeLinecap="round" />
      <path d="M26.5 7.5 21 16.5l9.8 1.8z" fill="#0c2a26" />
    </>
  ),
};
