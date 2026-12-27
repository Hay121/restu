// Alat capnya dilihat dari atas: alas selebar bekasnya, dan gagang kayu bulat di tengah.
// data-alat-cap: lihat globals.css.
export const StampTool = ({ className, onAnimationEnd }: { className: string; onAnimationEnd: () => void }) => (
  <svg viewBox="0 0 270 124" data-alat-cap onAnimationEnd={onAnimationEnd} className={`overflow-visible ${className}`} aria-hidden>
    <rect width="270" height="124" rx="13" fill="#0a221f" />
    <rect width="270" height="118" rx="13" fill="#1d4d45" />
    <path d="M13 4h244" stroke="#7fb8ac" strokeWidth="2.5" strokeLinecap="round" />
    <ellipse cx="149" cy="72" rx="47" ry="44" fill="#061a17" opacity="0.42" />
    <circle cx="135" cy="58" r="47" fill="#a8652c" />
    <circle cx="134" cy="56" r="44" fill="#d9985a" />
    <circle cx="132" cy="53" r="31" fill="#e6b27a" />
    <path d="M108 45a27 27 0 0 1 32-18" fill="none" stroke="#fbe3c2" strokeWidth="6" strokeLinecap="round" />
  </svg>
);
