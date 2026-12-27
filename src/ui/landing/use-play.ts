import { useEffect, useState } from "react";
import { FORM, type Play } from "./story";

const START: Play = { step: "asking", percent: FORM.value, isApproved: true };
export const HIT_AT_MS = 713; // Saat sosoknya menyentuh kertas, menurut keyframes mengecap di globals.css.
const NEXT = {
  stamping: { step: "replying", afterMs: 1_150 }, // Selama geraknya.
  replying: { step: "done", afterMs: 1_300 },
} as const;

export const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches; // Pengunjungnya meminta layar tanpa gerak.

// Jalannya contoh di halaman depan, dari permintaan sampai balasannya terkirim.
export function usePlay() {
  const [play, setPlay] = useState(START);
  const [isReplay, setReplay] = useState(false);

  useEffect(() => {
    if (play.step === "asking" || play.step === "done") return;
    const { step, afterMs } = NEXT[play.step];
    const timer = setTimeout(() => setPlay((now) => ({ ...now, step })), afterMs);
    return () => clearTimeout(timer);
  }, [play.step]);

  // Ponsel Android ikut bergetar saat capnya mendarat. iPhone tidak punya getar untuk halaman web.
  useEffect(() => {
    if (play.step !== "stamping" || !("vibrate" in navigator)) return;
    const timer = setTimeout(() => navigator.vibrate(35), HIT_AT_MS);
    return () => clearTimeout(timer);
  }, [play.step]);

  return {
    play,
    isReplay,
    setPercent: (percent: number) => setPlay({ ...START, percent }),
    // Yang ditolak permintaan aslinya, bukan angka yang sedang dicoba di mistar.
    decide: (isApproved: boolean) => setPlay({ step: isCalm() ? "replying" : "stamping", percent: isApproved ? play.percent : FORM.value, isApproved }),
    restart: () => {
      setPlay(START);
      setReplay(true);
    },
  };
}
