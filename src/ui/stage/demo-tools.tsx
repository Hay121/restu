"use client";

import { ChevronDown, Clapperboard } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { Problem } from "@/ui/problem";
import { TypingDots } from "@/ui/typing-dots";
import { useAction, type Act } from "@/ui/use-action";

type Order = StageView["orders"][number];
type Step = Order["demoSteps"][number];

const LABEL: Record<Step, string> = {
  pay: "Pelanggan membayar", // Di Panggung dibayar dari ponselnya (order-card.tsx).
  in_transit: "Paketnya diantar",
  delivered: "Paketnya sampai",
  cancelled: "Kurir batal",
  follow_up: "Waktu tindak lanjut tiba",
};

// Selama belum ada yang bisa ditekan lagi: yang sedang ditunggu.
function pauseOf(status: Order["status"], isWorking: boolean): string {
  if (isWorking) return status === "paid" ? "Restu sedang memesan kurirnya." : "Restu sedang menanggapi kabar ini.";
  if (status === "delivered") return "Paketnya sudah sampai di rumah.";
  return status === "paid" ? "Kurirnya belum dipesan." : "Pesanan ini berhenti di sini.";
}

// Yang di dunia nyata terjadi di luar toko, terlipat sampai dicari. Garisnya putus-putus dan bukan kertas, supaya jelas ini bukan
// tombol milik pemilik toko.
type Props = Pick<Order, "code" | "status"> & { steps: Step[]; isWorking: boolean; act: Act; onPlayed: () => void };

export function DemoTools({ code, status, steps, isWorking, act, onPlayed }: Props) {
  const { isSending, problem, run } = useAction();

  async function play(step: Step) {
    if (await run(() => act("demo/step", { orderCode: code, step }))) onPlayed();
  }

  return (
    <details className="group border-2 border-t-0 border-dashed border-tinta/45">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-bold @max-3xs:px-2 [&::-webkit-details-marker]:hidden">
        <Clapperboard size={18} strokeWidth={2} className="shrink-0" aria-hidden /> <span className="grow">Mainkan kelanjutannya (alat demo)</span>
        <ChevronDown size={16} strokeWidth={2.2} className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" aria-hidden />
      </summary>
      <div role="group" aria-label={`Alat demo untuk ${code}`} className="flex flex-wrap gap-2.5 px-4 pb-3.5 @max-3xs:px-2">
        {steps.length === 0 && (
          <p className="flex min-h-12 items-center gap-2.5 font-bold">
            {isWorking && <TypingDots className="bg-tinta" />} {pauseOf(status, isWorking)}
          </p>
        )}
        {steps.map((step) => (
          <button key={step} type="button" aria-disabled={isSending} onClick={() => play(step)} className="tombol tombol-polos tombol-kecil grow">
            {LABEL[step]}
          </button>
        ))}
      </div>
      <Problem text={problem} />
    </details>
  );
}
