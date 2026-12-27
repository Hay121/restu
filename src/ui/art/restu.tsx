// Sosok Restu: cap kayu yang bekerja sebagai asisten toko. Wajahnya mengikuti keadaannya.
export type Mood = "calm" | "asking" | "happy" | "asleep" | "puzzled";

const LEAN: Record<Mood, number> = { calm: 0, asking: 9, happy: 0, asleep: -3, puzzled: 0 }; // Condong badannya, dalam derajat.
const HEAD_ABOVE_WAIST = 120;

const FACE: Record<Mood, React.ReactNode> = {
  calm: (
    <>
      <g className="kedip" fill="#0c2a26">
        <ellipse cx="86" cy="62" rx="4.6" ry="5.6" />
        <ellipse cx="116" cy="62" rx="4.6" ry="5.6" />
      </g>
      <path d="M91 78c5 5 15 5 20 0" />
    </>
  ),
  asking: (
    <>
      <g className="kedip" fill="#0c2a26">
        <ellipse cx="91" cy="63" rx="4.8" ry="6" />
        <ellipse cx="121" cy="63" rx="4.8" ry="6" />
      </g>
      <path d="M83 49c4-4 9-5 13-3M116 46c4-2 9-1 12 2M99 80c5 3 11 2 15-2" />
    </>
  ),
  happy: (
    <>
      <path d="M79 65c3-7 11-7 14 0M109 65c3-7 11-7 14 0" />
      <path d="M89 76c4 9 20 9 24 0z" fill="#0c2a26" />
    </>
  ),
  asleep: <path d="M79 62c3 6 11 6 14 0M109 62c3 6 11 6 14 0M97 79h9" />,
  puzzled: (
    <>
      <g className="kedip" fill="#0c2a26">
        <ellipse cx="84" cy="64" rx="4.6" ry="5.6" />
        <ellipse cx="114" cy="62" rx="4.6" ry="5.6" />
      </g>
      <path d="M76 53c4-1 9-1 13 2M107 47c4-4 10-4 14-1M92 81c4-4 8 3 13-1 2-2 4-2 6-1" />
    </>
  ),
};

// Hiasan saja: yang ia ucapkan selalu ditulis di sebelahnya. Perbandingan ukurannya 200 × 284. data-sosok: dari sinilah ia
// melompat saat mengecap, lihat src/ui/stamp.
export function Restu({ mood = "calm", className = "h-40" }: { mood?: Mood; className?: string }) {
  const lean = LEAN[mood];
  const shift = Math.tan((lean * Math.PI) / 180) * HEAD_ABOVE_WAIST;
  const moving = "motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out";
  return (
    <svg viewBox="0 0 200 284" aria-hidden data-sosok className={`aspect-[200/284] w-auto shrink-0 overflow-visible ${className}`}>
      <g style={{ transformOrigin: "100px 226px", transform: `skewX(${-lean}deg)` }} className={moving}>
        <path d="M100 102c33 0 47 17 54 43 7 27 12 53 15 81H31c3-28 8-54 15-81 7-26 21-43 54-43z" fill="#1d4d45" />
        <path d="M100 102c33 0 47 17 54 43 7 27 12 53 15 81h-33c4-46-5-92-36-124z" fill="#153b35" />
        <path d="m78 154 9-46M122 154l-9-46" stroke="#fffefa" strokeWidth="7" />
        <path d="M73 150h54c3 0 5 2 5.5 5l7.5 71H60l7.5-71c.5-3 2.5-5 5.5-5z" fill="#fffefa" />
        <path d="M119 150h8c3 0 5 2 5.5 5l7.5 71h-15c0-28-2-52-6-76z" fill="#dcebe6" />
        <path d="M79 197h42v10c0 5-3 8-8 8H87c-5 0-8-3-8-8z" fill="#f7c6ce" />
        <rect x="75" y="161" width="50" height="22" rx="4" fill="#0c2a26" />
        <text x="100" y="176.7" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#fffefa">
          Restu
        </text>
        <path d="m85 100 15 15-12 15-12-21zM115 100l-15 15 12 15 12-21z" fill="#fffefa" />
      </g>
      <g style={{ transformOrigin: "100px 106px", transform: `translateX(${shift.toFixed(1)}px) rotate(${lean * 1.1}deg)` }} className={moving}>
        <circle cx="100" cy="60" r="47" fill="#e0a568" />
        <path d="M133 27a47 47 0 0 1-66 66c40 6 71-26 66-66z" fill="#c78746" />
        <path d="M65 47c4-10 11-17 21-20" fill="none" stroke="#fbe0bb" strokeWidth="7" strokeLinecap="round" />
        <g fill="#e27f63" opacity="0.45">
          <circle cx="75" cy="75" r="6.5" />
          <circle cx="127" cy="74" r="6.5" />
        </g>
        <g fill="none" stroke="#0c2a26" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round">
          {FACE[mood]}
        </g>
        <g transform="rotate(24 146 30)">
          <path d="M141 4h9v52h-9z" fill="#f7c6ce" />
          <path d="M146.500 4h3.5v52h-3.5z" fill="#e3a3af" />
          <path d="M141 4V-.5a3.500 3.500 0 0 1 3.500-3.500h2a3.500 3.500 0 0 1 3.500 3.500V4z" fill="#7a4a6b" />
          <path d="M141 56h9l-4.5 12z" fill="#fbe0bb" />
          <path d="m143.800 63.500 1.700 4.500 1.700-4.500z" fill="#0c2a26" />
        </g>
      </g>
      <rect x="10" y="224" width="180" height="34" rx="8" fill="#c78746" />
      <rect x="10" y="224" width="180" height="13" rx="6.5" fill="#eabb83" />
      <path d="M18 257h164v14a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3z" fill="#0c2a26" />
    </svg>
  );
}
