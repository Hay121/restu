import { useState } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { GuideStep } from "@/domain/demo/scenarios";
import { calledAs } from "./speech";

export type GuideOffer = ReturnType<typeof useGuide>;
// ready: teksnya sudah terisi, tinggal dikirim. idle: kotaknya kosong dan tidak ada yang berjalan.
export type Phase = "ready" | "idle" | "arriving" | "working" | "waiting";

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
  const isResting = phase === "idle" || phase === "ready";
  const isRepeatDone = chosen?.isRepeat === true && chosen.wasBusy && isResting;
  if (isRepeatDone) {
    setSeen({ done, latest: chosen.number, isRepeat: true });
    setChosen(null);
  } else if (chosen?.isRepeat && !chosen.wasBusy && phase !== null && !isResting) setChosen({ ...chosen, wasBusy: true });

  const isDone = chosen !== null && (chosen.isRepeat ? isRepeatDone : done.includes(chosen.number));
  const picked = isDone ? undefined : tried;
  // Bila semuanya sudah tercentang, yang mengulang ditawari langkah sesudahnya.
  const following = seen.isRepeat ? steps[steps.findIndex(({ number }) => number === seen.latest) + 1] : undefined;
  return {
    step: picked ?? steps.find(({ number }) => !done.includes(number)) ?? following,
    isPicked: picked !== undefined,
    justDone: picked ? null : (newlyDone ?? seen.latest), // Langkah yang baru saja diselesaikan pengunjung.
    phase: picked ? phase : ("idle" as const),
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

// Yang sedang terjadi pada sebuah langkah. null bila tidak diketahui, karena activity milik percakapan yang sedang dibuka.
// Perintah pemilik dibaca dari misinya. isFilled: kotak tulisnya masih berisi. Tidak harus teks aslinya, karena pengunjung
// boleh mengubahnya dulu.
export function phaseOf(stage: Pick<StageView, "activity" | "runs" | "chat">, step: GuideStep, customerName: string, { isLoading, isFilled }: { isLoading: boolean; isFilled: boolean }): Phase | null {
  const { activity, runs } = stage;
  const resting = isFilled ? "ready" : "idle";
  if (step.customer) {
    if (step.customer !== customerName) return null;
    if (isLoading) return isFilled ? "ready" : null;
    if (activity === "stuck") return null;
    if (isArriving(stage)) return "arriving";
    if (activity === "stopping") return "working";
    return activity === "idle" ? resting : activity;
  }
  const mission = runs.find(({ trigger, finishedAt }) => trigger === "owner_mission" && finishedAt === null);
  if (!mission) return resting;
  return mission.status === "running" ? "working" : "waiting";
}

// Langkah rencana yang sedang dikerjakan untuk sebuah langkah Panduan, misalnya "Restu mengerjakan 2 dari 5: Cek ongkir".
export function liveStepOf(runs: StageView["runs"], step: GuideStep | undefined): string | null {
  const run = runs.find(({ status, trigger }) => status === "running" && (trigger === "owner_mission") === !step?.customer);
  const index = run?.plan.findIndex(({ status }) => status === "in_progress") ?? -1;
  return run && index >= 0 ? `Restu mengerjakan ${index + 1} dari ${run.plan.length}: ${run.plan[index]!.title}` : null;
}

// Yang baru saja dibayar masih dikerjakan, jadi belum dianggap terlambat.
export const hasBill = (orders: Pick<StageView["orders"][number], "status">[]) => orders.some(({ status }) => status === "awaiting_payment" || status === "paid" || status === "processing");

// first: nomor langkah yang harus dikerjakan lebih dulu.
export type Obstacle = { text: string; first?: number };

// Yang membuat langkahnya tidak akan selesai, walau teksnya dikirim. Paling banyak 66 huruf, seperti kalimat langkahnya.
export function obstacleOf({ agent, activity, conversation, orders, canAttachProof }: Pick<StageView, "agent" | "activity" | "conversation" | "orders" | "canAttachProof">, step: GuideStep | undefined, customerName: string, isLoading: boolean): Obstacle | null {
  if (agent.isPaused) return activity === "stopping" ? null : { text: "Restu masih dijeda. Tekan “Nyalakan lagi” dulu." };
  if (!step?.customer || isLoading) return null;
  const name = calledAs(step.customer);
  if (step.customer !== customerName) return { text: `Lanjutkan di percakapan ${name}.` };
  if (conversation?.isTakenOver) return { text: "Kamu masih memegang percakapannya. Kembalikan dulu ke Restu." };
  if (activity === "stuck") return { text: "Restu berhenti di tengah jalan. Sebabnya ada di Meja pemilik." };
  if (step.hasProof && !canAttachProof) return { text: `${name} tidak punya tagihan lagi. Kembalikan dulu tokonya ke awal.` };
  if (!step.text && !hasBill(orders)) return { text: `Belum ada tagihan ${name}.`, first: 1 };
  return null;
}
