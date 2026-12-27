"use client";

import { Clapperboard } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { Problem } from "@/ui/problem";
import { TypingDots } from "@/ui/typing-dots";
import { useAction, type Act } from "@/ui/use-action";

type Order = StageView["orders"][number];
type Step = Order["demoSteps"][number];

const LABEL: Record<Step, string> = {
  pay: "Pelanggan membayar",
  in_transit: "Paketnya diantar",
  delivered: "Paketnya sampai",
  cancelled: "Kurir batal",
  follow_up: "Waktu tindak lanjut tiba",
};

// Selama belum ada yang bisa ditekan lagi: sebabnya, dan yang sedang ditunggu.
function pauseOf(status: Order["status"], isWorking: boolean): { lead: string; text: string } {
  if (isWorking) return { lead: "kejadian berikutnya menunggu Restu.", text: status === "paid" ? "Restu sedang memesan kurirnya." : "Restu sedang menanggapi kabar ini." };
  if (status === "delivered") return { lead: "semua kejadiannya sudah dimainkan.", text: "Paketnya sudah sampai di rumah." };
  return { lead: "belum ada kejadian berikutnya.", text: status === "paid" ? "Kurirnya belum dipesan." : "Pesanan ini berhenti di sini." };
}

// Yang di dunia nyata terjadi di luar toko. Garisnya putus-putus dan bukan kertas, supaya jelas ini bukan tombol milik pemilik
// toko.
type Props = Pick<Order, "code" | "status"> & { steps: Step[]; isWorking: boolean; act: Act; onPlayed: () => void };

export function DemoTools({ code, status, steps, isWorking, act, onPlayed }: Props) {
  const { isSending, problem, run } = useAction();
  const pause = steps.length === 0 && pauseOf(status, isWorking);

  async function play(step: Step) {
    if (await run(() => act("demo/step", { orderCode: code, step }))) onPlayed();
  }

  return (
    <div role="group" aria-label={`Alat demo untuk ${code}`} className="border-2 border-t-0 border-dashed border-tinta/45 px-4 pt-3 pb-3.5 @max-3xs:px-2">
      <p className="flex items-start gap-2 text-sm font-semibold">
        <Clapperboard size={18} strokeWidth={2} className="mt-px shrink-0" aria-hidden /> {`Alat demo: ${pause ? pause.lead : "tekan untuk memainkan kejadiannya."}`}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        {pause && (
          <p className="flex min-h-12 items-center gap-2.5 font-bold">
            {isWorking && <TypingDots className="bg-tinta" />} {pause.text}
          </p>
        )}
        {steps.map((step) => (
          <button key={step} type="button" aria-disabled={isSending} onClick={() => play(step)} className="tombol tombol-polos tombol-kecil grow">
            {LABEL[step]}
          </button>
        ))}
      </div>
      <Problem text={problem} />
    </div>
  );
}
