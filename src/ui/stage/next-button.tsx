import { ArrowRight, Hourglass, LoaderCircle, RotateCcw, SendHorizontal, Swords, Wallet, type LucideIcon } from "lucide-react";
import type { MouseEvent, RefObject } from "react";
import { formatRupiah } from "@/lib/money";
import { calledAs } from "./speech";
import { actLabel, type Move } from "./story";

export type NextButtonProps = {
  ref: RefObject<HTMLButtonElement | null>;
  move: Move;
  customerName: string;
  isSending: boolean;
  onPress: () => void; // Tidak dipanggil untuk "send": tombolnya yang mengirim formulirnya.
};

// Satu tombol untuk seluruh ponselnya: kirim, bayar, atau lanjut ke babak berikutnya. Elemennya selalu sama, jadi fokusnya tidak
// hilang saat tulisannya berganti. Selama bukan giliran ponselnya, ia tampil sebagai keterangan biasa.
export function NextButton({ ref, move, customerName, isSending, onPress }: NextButtonProps) {
  const { icon: Icon, text } = isSending ? { icon: LoaderCircle, text: "Mengirim…" } : lookOf(move, customerName);
  const isWaiting = isSending || move.kind === "wait";
  // Sekali tekan, tombolnya bisa langsung menjadi tombol kirim. Tanpa preventDefault peramban ikut mengirim formulirnya, jadi
  // contoh pesannya terkirim sebelum sempat dibaca.
  function handleClick(event: MouseEvent) {
    if (move.kind === "send" && !isWaiting) return;
    event.preventDefault();
    if (!isWaiting) onPress();
  }
  return (
    <button
      ref={ref}
      type={move.kind === "send" ? "submit" : "button"}
      aria-disabled={isWaiting}
      onClick={handleClick}
      className={
        isWaiting
          ? "mb-1 flex min-h-13 w-full cursor-default items-center justify-center gap-2 px-2 text-center text-sm leading-tight font-bold text-balance"
          : "tombol w-full px-3"
      }
    >
      <Icon size={19} strokeWidth={2.2} className={`shrink-0 ${Icon === LoaderCircle ? "motion-safe:animate-spin" : ""}`} aria-hidden /> {text}
    </button>
  );
}

function lookOf(move: Move, customerName: string): { icon: LucideIcon; text: string } {
  switch (move.kind) {
    case "send":
      return { icon: SendHorizontal, text: `Kirim pesan ${calledAs(customerName)}` };
    case "pay":
      return { icon: Wallet, text: `Bayar ${formatRupiah(move.totalIdr)} (simulasi)` };
    case "go":
      return move.isRepeat ? { icon: RotateCcw, text: `Ulangi: ${actLabel(move.story)}` } : { icon: ArrowRight, text: `Lanjut: ${actLabel(move.story)}` };
    case "more":
      return { icon: Swords, text: "Percobaan lain" };
    case "wait":
      return { icon: move.isBusy ? LoaderCircle : Hourglass, text: move.text };
  }
}
