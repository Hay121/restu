import { useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { GuideStep } from "@/domain/demo/scenarios";

export type GuideOffer = ReturnType<typeof useGuide>;
export type Phase = "idle" | "working" | "waiting";

// Langkah Panduan yang sedang ditawarkan: yang dipilih pengunjung, atau yang berikutnya. Dipegang Stage, karena bisa dipilih
// dari karcisnya, dari daftarnya, dan dari contoh pesan di ponsel.
export function useGuide(steps: GuideStep[], done: number[], onPick: (step: GuideStep) => void) {
  const [chosen, setChosen] = useState<{ number: number; wasDone: boolean } | null>(null);
  // Yang terakhir selesai sejak halamannya dibuka. Langkah juga bisa selesai tanpa dipilih, misalnya dibayar dari halaman bayar.
  const [seen, setSeen] = useState<{ done: number[]; latest: number | null }>({ done, latest: null });
  const newlyDone = done.find((number) => !seen.done.includes(number));
  if (newlyDone !== undefined) setSeen({ done, latest: newlyDone });
  const isNewlyDone = chosen !== null && !chosen.wasDone && done.includes(chosen.number);
  // Langkah yang memang sudah tercentang saat dipilih tetap ditawarkan sampai yang lain dipilih: ia sedang dicoba lagi.
  const picked = isNewlyDone ? undefined : steps.find(({ number }) => number === chosen?.number);
  return {
    step: picked ?? steps.find(({ number }) => !done.includes(number)),
    isPicked: picked !== undefined && !chosen?.wasDone, // Teksnya sudah terisi, tinggal dikirim.
    justDone: picked ? null : (newlyDone ?? seen.latest), // Langkah yang baru saja diselesaikan pengunjung.
    pick: (step: GuideStep) => {
      setChosen({ number: step.number, wasDone: done.includes(step.number) });
      setSeen({ done, latest: null });
      onPick(step);
    },
  };
}

// Yang sedang terjadi pada sebuah langkah: Restu bekerja, menunggu pemilik, atau belum apa-apa. activity milik percakapan
// yang sedang dibuka, jadi hanya berlaku untuk langkah pelanggan itu. Perintah pemilik dibaca dari misinya.
export function phaseOf({ activity, runs }: Pick<StageView, "activity" | "runs">, step: GuideStep | undefined, customerName: string): Phase {
  if (step?.customer) return step.customer === customerName && (activity === "working" || activity === "waiting") ? activity : "idle";
  const mission = step && runs.find(({ trigger, finishedAt }) => trigger === "owner_mission" && finishedAt === null);
  if (!mission) return "idle";
  return mission.status === "running" ? "working" : "waiting";
}
