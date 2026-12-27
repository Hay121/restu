"use client";

import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { Ref } from "react";
import { Meter } from "@/ui/meter";

type Props = {
  titles: string[];
  chosen: number;
  done: number; // Bagian tayangan ini yang sudah lewat, dari 0 sampai 1.
  isPlaying: boolean;
  onPlay: () => void;
  onChoose: (position: number) => void;
  playRef: Ref<HTMLButtonElement>;
};

// Pita rekamannya: tombol putar, lalu satu ruas untuk tiap bagian. Ruas yang sudah dilewati terisi penuh.
export function TourControls({ titles, chosen, done, isPlaying, onPlay, onChoose, playRef }: Props) {
  const isOver = done === 1;
  const [Icon, label] = isOver ? [RotateCcw, "Putar lagi"] : isPlaying ? [Pause, "Hentikan sebentar"] : [Play, "Lanjutkan"];
  const following = titles[chosen + 1];
  return (
    <div className="flex items-center gap-x-3 bg-kertas px-3 pt-2 pb-1.5 shadow-kertas max-lg:-mx-1.5 sm:flex-wrap sm:gap-x-4 sm:gap-y-1.5 sm:px-4">
      <button ref={playRef} type="button" onClick={onPlay} className="tombol tombol-kecil shrink-0 sm:min-w-48">
        <Icon size={18} strokeWidth={2.2} aria-hidden /> <span className="max-sm:sr-only">{label}</span>
      </button>
      <div className="relative min-w-0 flex-1">
        <p aria-hidden className="pointer-events-none absolute inset-x-0 top-0 truncate text-[min(0.875rem,3.7vw)] font-bold sm:hidden">
          {titles[chosen]}
        </p>
        <ol className="flex gap-1 sm:gap-3">
          {titles.map((title, position) => (
            <li key={title} className="min-w-0 flex-auto">
              <button
                type="button"
                aria-current={position === chosen ? "step" : undefined}
                onClick={() => onChoose(position)}
                className="group flex min-h-11 w-full cursor-pointer flex-col justify-center gap-1.5 text-left text-sm font-semibold aria-[current]:font-extrabold max-sm:pt-5 sm:hover:underline sm:hover:underline-offset-4"
              >
                <span className="w-full">
                  <Meter part={position < chosen ? 1 : position === chosen ? done : 0} />
                </span>
                <span className="truncate max-sm:sr-only">{title}</span>
              </button>
            </li>
          ))}
        </ol>
        <progress aria-label="Kemajuan tayangan" value={done} className="sr-only" />
      </div>
      {isOver && following && (
        <button type="button" onClick={() => onChoose(chosen + 1)} className="tombol tombol-kecil shrink-0">
          {/* Di ponsel yang sempit cukup ikonnya, supaya tiap ruasnya tetap selebar ujung jari. */}
          <SkipForward size={18} strokeWidth={2.2} aria-hidden className="min-[23.5rem]:hidden" />
          <span className="max-[23.5rem]:sr-only">
            Lanjut<span className="max-sm:sr-only">: {following}</span>
          </span>
        </button>
      )}
    </div>
  );
}
