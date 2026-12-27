"use client";

import { Clapperboard } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { Problem } from "@/ui/problem";
import { useAction, type Act } from "@/ui/use-action";

type Step = StageView["orders"][number]["demoSteps"][number];

const LABEL: Record<Step, string> = {
  pay: "Pelanggan membayar",
  in_transit: "Kurir membawa paketnya",
  delivered: "Paketnya sampai",
  cancelled: "Kurir batal",
  follow_up: "Waktu tindak lanjut tiba",
};

// Yang di dunia nyata terjadi di luar toko. Garisnya putus-putus dan bukan kertas, supaya jelas ini bukan tombol milik pemilik
// toko.
export function DemoTools({ code, steps, act, onPlayed }: { code: string; steps: Step[]; act: Act; onPlayed: () => void }) {
  const { isSending, problem, run } = useAction();

  async function play(step: Step) {
    if (await run(() => act("demo/step", { orderCode: code, step }))) onPlayed();
  }

  return (
    <div role="group" aria-label={`Alat demo untuk ${code}`} className="border-2 border-t-0 border-dashed border-tinta/45 px-4 pt-3 pb-3.5 @max-3xs:px-2">
      <p className="flex items-start gap-2 text-sm font-semibold">
        <Clapperboard size={18} strokeWidth={2} className="mt-px shrink-0" aria-hidden /> Alat demo: tekan untuk memainkan kejadiannya.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2.5">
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
