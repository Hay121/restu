"use client";

import { Play } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { DemoVideo as Video } from "@/lib/demo-video";

const FRAME = "aspect-video w-full rounded-m bg-tinta";
const focusOn = (player: HTMLElement | null) => player?.focus();

// Pemutarnya baru dimuat sesudah sampulnya ditekan, jadi pengunjung yang tidak menonton tidak mengunduh apa pun dari
// situs lain. Tanpa JavaScript, sampulnya tetap tautan biasa ke videonya.
export function DemoVideo({ url, siteName, player }: Video) {
  const [isOpen, setOpen] = useState(false);

  function play(event: MouseEvent) {
    if (!player || event.ctrlKey || event.metaKey || event.shiftKey) return; // Dibuka di tab atau jendela lain.
    event.preventDefault();
    setOpen(true);
  }

  if (isOpen && player) {
    return (
      <div className="col-span-full max-w-4xl">
        {player.tag === "iframe" ? (
          <iframe ref={focusOn} title="Video demo Restu" src={player.src} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen className={FRAME} />
        ) : (
          <video ref={focusOn} aria-label="Video demo Restu" src={player.src} controls autoPlay playsInline className={FRAME} />
        )}
        <a href={url} className="inline-flex min-h-11 items-center font-bold underline decoration-[1.5px] underline-offset-4">
          Tidak bisa diputar? Buka di {siteName}
        </a>
      </div>
    );
  }
  return (
    <a href={url} onClick={play} className="bisa-diangkat flex items-center gap-4 rounded-m bg-tinta py-3.5 pr-6 pl-4 text-kertas">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-kertas text-tinta">
        <Play size={22} fill="currentColor" strokeWidth={2} aria-hidden className="ml-0.5" />
      </span>
      <span className="leading-snug">
        <span className="block text-lg font-bold">Tonton video demo</span>
        <span className="text-sm text-tinta-pudar">{player ? `Dimuat dari ${siteName} sesudah ditekan` : `Dibuka di ${siteName}`}</span>
      </span>
    </a>
  );
}
