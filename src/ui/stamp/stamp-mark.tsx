type Props = { isApproved: boolean; name: string; time: string; className?: string };

const LONGEST_BETWEEN_LINES = 13; // Huruf yang muat di antara kedua garis hiasnya.
const NAME_SPACE = 380; // Jumlah huruf kali ukurannya, bila seluruh lebar capnya dipakai.

// Bekas cap pemilik di atas kertas, motif khas Restu (PRD §7.1). Tintanya diberi serat oleh InkFilter, dan menyatu dengan
// tulisan di bawahnya.
export function StampMark({ isApproved, name, time, className = "w-64" }: Props) {
  const signature = `${name}, ${time}`;
  const isShort = signature.length <= LONGEST_BETWEEN_LINES;
  return (
    <svg
      viewBox="0 0 270 124"
      role="img"
      aria-label={`Dicap ${isApproved ? "DIRESTUI" : "DITOLAK"} oleh ${signature}`}
      className={`block max-w-full -rotate-8 overflow-visible font-sans font-extrabold mix-blend-multiply ${isApproved ? "text-restu" : "text-tolak"} ${className}`}
    >
      <g filter="url(#tinta-cap)" fill="none" stroke="currentColor">
        <rect x="6" y="6" width="258" height="112" rx="14" strokeWidth="8" />
        <rect x="17" y="17" width="236" height="90" rx="6" strokeWidth="2.4" />
        <text x="135" y="67" textAnchor="middle" fontSize={isApproved ? 46 : 49} letterSpacing="0.5" fill="currentColor" stroke="none">
          {isApproved ? "DIRESTUI" : "DITOLAK"}
        </text>
        {isShort && <path d="M31 87h41M198 87h41" strokeWidth="3.4" strokeLinecap="round" />}
        <text x="135" y="94" textAnchor="middle" fontSize={Math.min(19.5, NAME_SPACE / signature.length)} fill="currentColor" stroke="none">
          {signature}
        </text>
      </g>
    </svg>
  );
}
