import { Check } from "lucide-react";
import Link from "next/link";
import type { RefObject } from "react";
import type { GuideStep } from "@/domain/demo/scenarios";
import { Avatar } from "@/ui/avatar";
import { Dialog } from "@/ui/dialog";

type Props = {
  ref: RefObject<HTMLDialogElement | null>;
  steps: GuideStep[];
  done: number[];
  progress: string;
  ownerName: string;
  isPresenting: boolean;
  onPick: (step: GuideStep) => void;
};

// Daftar periksa Panduan. Wajah di tiap barisnya orang yang sedang kamu mainkan.
export const GuideList = ({ ref, steps, done, progress, ownerName, isPresenting, onPick }: Props) => (
  <Dialog ref={ref} title="Panduan tiga menit" note={`${progress}. Urutannya bebas, kecuali “Bayar sampai kurir” yang melanjutkan “Pesanan biasa”.`} isWide>
    <ol className="-mt-4">
      {steps.map((step) => (
        <Row key={step.number} step={step} isDone={done.includes(step.number)} ownerName={ownerName} onPick={() => onPick(step)} />
      ))}
    </ol>
    <p className="border-t-[1.5px] border-garis pt-3 text-sm text-tinta-2">
      Mode Presentasi menampilkan satu kalimat besar tentang yang sedang terjadi, untuk video atau layar proyektor.{" "}
      <Link href={isPresenting ? "/demo" : "/demo?presentasi=1"} replace scroll={false} onClick={() => ref.current?.close()} className="inline-flex min-h-11 items-center font-bold text-tinta underline decoration-[1.5px] underline-offset-4">
        {isPresenting ? "Matikan" : "Nyalakan"} Mode Presentasi
      </Link>
    </p>
  </Dialog>
);

function Row({ step: { number, title, hint, asks = "", text, customer }, isDone, ownerName, onPick }: { step: GuideStep; isDone: boolean; ownerName: string; onPick: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-garis py-3.5 not-first:border-t-[1.5px]">
      <span aria-hidden className="relative self-start">
        <Avatar name={customer ?? ownerName} />
        <span className={`absolute -right-1.5 -bottom-1.5 grid size-6 place-items-center rounded-full text-xs font-extrabold ring-2 ring-kertas ${isDone ? "bg-tinta text-kertas" : "bg-meja text-tinta"}`}>
          {isDone ? <Check size={14} strokeWidth={3.2} /> : number}
        </span>
      </span>
      <div className="min-w-0 flex-1 basis-44">
        <h3 className="font-bold">
          {title} {isDone && <span className="sr-only">sudah selesai</span>}
        </h3>
        <p className="text-sm text-tinta-2">
          {hint} {asks}
        </p>
      </div>
      <button type="button" onClick={onPick} className="tombol tombol-polos tombol-kecil max-sm:ml-[3.625rem]">
        {!text ? "Buka pesanannya" : customer ? "Isi teksnya" : "Isi perintahnya"} <span className="sr-only">untuk langkah {number}</span>
      </button>
    </li>
  );
}
