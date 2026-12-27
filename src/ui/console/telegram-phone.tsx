export type PhoneState = "off" | "empty" | "linked" | "failing";

// Ponsel pemilik dengan Kartu Restu di chat-nya, atau tempat kartunya yang masih kosong. Hiasan saja: keadaannya selalu
// ditulis di sebelahnya.
export const TelegramPhone = ({ state, className }: { state: PhoneState; className?: string }) => {
  const hasCard = state === "linked" || state === "failing";
  return (
    <svg viewBox="8 2 84 120" className={className} aria-hidden>
      <rect x="8" y="2" width="70" height="120" rx="12" fill="var(--color-tinta)" />
      <rect x="12" y="9" width="62" height="106" rx="6" fill={state === "off" ? "#31504b" : "var(--color-air)"} />
      {state !== "off" && (
        <>
          <path d="M12 15a6 6 0 0 1 6-6h50a6 6 0 0 1 6 6v13H12z" fill="#2f9fd6" />
          <path d="m19 18 13-5-3.6 11-3.7-3.4-1.9 2.2-.3-3.6z" fill="#fff" />
          <path d="M37 18.5h22" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <path d="M18 39h34" stroke="var(--color-garis-kuat)" strokeWidth="3" strokeLinecap="round" opacity="0.45" />
        </>
      )}
      {hasCard ? (
        <>
          <path d="M18 47h50v56H18z" fill="#fff" />
          <path d="M18 47h50v9H18z" fill="var(--color-tunggu-isi)" />
          <path d="M23 65h28M23 73h38" stroke="var(--color-tinta)" strokeWidth="3.4" strokeLinecap="round" />
          <rect x="23" y="84" width="19" height="12" rx="3" fill="var(--color-restu)" />
          <path d="m29 90 2.6 2.5 4.5-5" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="45" y="84.8" width="17.5" height="10.4" rx="3" fill="#fff" stroke="var(--color-tolak)" strokeWidth="1.6" />
          <path d="m51.3 87.5 5 5m0-5-5 5" stroke="var(--color-tolak)" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : (
        <path d="M18.5 47.5h49v55h-49z" fill="none" stroke={state === "off" ? "#5c7d77" : "var(--color-garis-kuat)"} strokeWidth="1.8" strokeDasharray="5 4" />
      )}
      {hasCard && (
        <g transform="translate(77 104)">
          <circle r="13" fill={state === "failing" ? "var(--color-tolak)" : "var(--color-tinta)"} stroke="var(--color-kertas)" strokeWidth="3" />
          <path d={state === "failing" ? "M0-5.5v6.5M0 5.3v.2" : "m-5.2.3 3.6 3.5 6.6-7.2"} stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
};
