// Saringan tinta untuk StampMark: tepinya kasar, ada serat kertas yang tidak terkena, dan tekanannya tidak rata. Cukup satu
// untuk semua cap, ditaruh di kerangka halaman (src/app/layout.tsx).
export const InkFilter = () => (
  <svg width="0" height="0" aria-hidden className="absolute">
    <filter id="tinta-cap" x="-4%" y="-8%" width="108%" height="116%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.42" numOctaves="3" seed="7" result="serat" />
      <feTurbulence type="fractalNoise" baseFrequency="0.022 0.05" numOctaves="2" seed="21" result="tekanan" />
      <feColorMatrix in="serat" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -8 6" result="bintik" />
      <feColorMatrix in="tekanan" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.4 2.75" result="tipis" />
      <feDisplacementMap in="SourceGraphic" in2="serat" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="kasar" />
      <feComposite in="kasar" in2="bintik" operator="in" result="berserat" />
      <feComposite in="berserat" in2="tipis" operator="in" />
    </filter>
  </svg>
);
