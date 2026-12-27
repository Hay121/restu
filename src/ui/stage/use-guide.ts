import { useState } from "react";
import type { GuideStep } from "@/domain/demo/scenarios";

export type GuideOffer = ReturnType<typeof useGuide>;

// Langkah Panduan yang sedang ditawarkan: yang dipilih pengunjung, atau yang berikutnya. Dipegang Stage, karena bisa dipilih
// dari karcisnya, dari daftarnya, dan dari contoh pesan di ponsel.
export function useGuide(steps: GuideStep[], done: number[], onPick: (step: GuideStep) => void) {
  const [chosen, setChosen] = useState<{ number: number; wasDone: boolean } | null>(null);
  const isNewlyDone = chosen !== null && !chosen.wasDone && done.includes(chosen.number);
  // Langkah yang memang sudah tercentang saat dipilih tetap ditawarkan sampai yang lain dipilih: ia sedang dicoba lagi.
  const picked = isNewlyDone ? undefined : steps.find(({ number }) => number === chosen?.number);
  return {
    step: picked ?? steps.find(({ number }) => !done.includes(number)),
    isPicked: picked !== undefined && !chosen?.wasDone, // Teksnya sudah terisi, tinggal dikirim.
    justDone: isNewlyDone ? chosen.number : null, // Langkah yang baru saja diselesaikan pengunjung.
    pick: (step: GuideStep) => {
      setChosen({ number: step.number, wasDone: done.includes(step.number) });
      onPick(step);
    },
  };
}
