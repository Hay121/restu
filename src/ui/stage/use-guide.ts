import { useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { GuideStep } from "@/domain/demo/scenarios";

export type GuideOffer = ReturnType<typeof useGuide>;
export type Phase = "idle" | "arriving" | "working" | "waiting";

// Langkah Panduan yang sedang ditawarkan: yang dipilih pengunjung, atau yang berikutnya. Dipegang Stage, karena bisa dipilih
// dari karcisnya, dari daftarnya, dan dari contoh pesan di ponsel.
export function useGuide(steps: GuideStep[], done: number[], onPick: (step: GuideStep) => void, phaseOfStep: (step: GuideStep) => Phase | null) {
  // isRepeat: sudah tercentang saat dipilih, jadi selesainya bukan dari centangnya, melainkan dari Restu yang sibuk lalu diam lagi.
  const [chosen, setChosen] = useState<{ number: number; isRepeat: boolean; wasBusy: boolean } | null>(null);
  // Yang terakhir selesai sejak halamannya dibuka. Langkah juga bisa selesai tanpa dipilih, misalnya dibayar dari halaman bayar.
  const [seen, setSeen] = useState<{ done: number[]; latest: number | null; isRepeat: boolean }>({ done, latest: null, isRepeat: false });
  const newlyDone = done.find((number) => !seen.done.includes(number));
  if (newlyDone !== undefined) setSeen({ done, latest: newlyDone, isRepeat: false });

  const tried = steps.find(({ number }) => number === chosen?.number);
  const phase = tried ? phaseOfStep(tried) : "idle";
  const isRepeatDone = chosen?.isRepeat === true && chosen.wasBusy && phase === "idle";
  if (isRepeatDone) {
    setSeen({ done, latest: chosen.number, isRepeat: true });
    setChosen(null);
  } else if (chosen?.isRepeat && !chosen.wasBusy && phase !== null && phase !== "idle") setChosen({ ...chosen, wasBusy: true });

  const isDone = chosen !== null && (chosen.isRepeat ? isRepeatDone : done.includes(chosen.number));
  const picked = isDone ? undefined : tried;
  // Bila semuanya sudah tercentang, yang mengulang ditawari langkah sesudahnya.
  const following = seen.isRepeat ? steps[steps.findIndex(({ number }) => number === seen.latest) + 1] : undefined;
  return {
    step: picked ?? steps.find(({ number }) => !done.includes(number)) ?? following,
    isPicked: picked !== undefined, // Teksnya sudah terisi, tinggal dikirim.
    justDone: picked ? null : (newlyDone ?? seen.latest), // Langkah yang baru saja diselesaikan pengunjung.
    phase: phase ?? "idle",
    pick: (step: GuideStep) => {
      setChosen({ number: step.number, isRepeat: done.includes(step.number), wasBusy: false });
      setSeen({ done, latest: null, isRepeat: false });
      onPick(step);
    },
  };
}

// Pesan pelanggan yang sudah masuk, tetapi run-nya belum mulai.
export const isArriving = ({ runs, activity, chat }: Pick<StageView, "runs" | "activity"> & { chat: Pick<StageView["chat"][number], "sender">[] }) =>
  activity === "working" && chat.at(-1)?.sender === "customer" && !runs.some(({ status }) => status === "running");

// Yang sedang terjadi pada sebuah langkah: pesannya baru masuk, Restu bekerja, menunggu pemilik, atau belum apa-apa. null
// bila tidak diketahui, karena activity milik percakapan yang sedang dibuka. Perintah pemilik dibaca dari misinya.
export function phaseOf(stage: Pick<StageView, "activity" | "runs" | "chat">, step: GuideStep | undefined, customerName: string, isLoading: boolean): Phase | null {
  const { activity, runs } = stage;
  if (step?.customer) {
    if (isLoading || step.customer !== customerName || activity === "stuck") return null;
    if (isArriving(stage)) return "arriving";
    return activity === "stopping" ? "working" : activity;
  }
  const mission = step && runs.find(({ trigger, finishedAt }) => trigger === "owner_mission" && finishedAt === null);
  if (!mission) return "idle";
  return mission.status === "running" ? "working" : "waiting";
}

// Yang membuat Restu tidak akan menanggapi langkahnya, walau teksnya dikirim.
export function obstacleOf({ agent, activity, conversation }: Pick<StageView, "agent" | "activity" | "conversation">, step: GuideStep | undefined, customerName: string): string | null {
  if (agent.isPaused) return activity === "stopping" ? null : "Restu masih dijeda. Tekan “Nyalakan lagi” dulu.";
  if (step?.customer === customerName && conversation?.isTakenOver) return "Percakapannya masih kamu pegang. Tekan “Kembalikan ke Restu” di Meja pemilik dulu.";
  return null;
}
