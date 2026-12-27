import { StampMark } from "./stamp-mark";
import { StampTool } from "./stamp-tool";

type Props = Parameters<typeof StampMark>[0] & { isFresh: boolean };

// Bekas cap, dan bila baru saja diputuskan (isFresh), alatnya turun menghantam kertas lalu terangkat lagi. Waktunya diatur
// keyframes di globals.css: bekasnya baru tampak saat alatnya menyentuh kertas. Beri kertasnya kelas SHEET_HIT supaya ikut
// terhentak.
export const Stamping = ({ isFresh, className = "w-64", ...mark }: Props) => (
  <div className="relative w-fit">
    <StampMark {...mark} className={`${className} ${isFresh ? "motion-safe:animate-cap" : ""}`} />
    {isFresh && <StampTool className={`pointer-events-none invisible absolute inset-0 -rotate-8 motion-safe:animate-hantam ${className}`} />}
  </div>
);

export const SHEET_HIT = "motion-safe:animate-hentak";
