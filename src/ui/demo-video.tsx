"use client";

import { Play } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { DemoVideo as Video } from "@/lib/demo-video";

const FRAME = "aspect-video w-full rounded-l bg-jejak-latar";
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
      <div>
        {player.tag === "iframe" ? (
          <iframe ref={focusOn} title="Video demo Restu" src={player.src} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen className={FRAME} />
        ) : (
          <video ref={focusOn} aria-label="Video demo Restu" src={player.src} controls autoPlay playsInline className={FRAME} />
        )}
        <a href={url} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
          Tidak bisa diputar? Buka di {siteName}
        </a>
      </div>
    );
  }
  return (
    <a href={url} onClick={play} className={`group flex flex-col items-center justify-center px-4 text-center text-jejak-teks ${FRAME}`}>
      <span className="grid size-16 place-items-center rounded-full bg-kertas text-tinta motion-safe:transition-transform motion-safe:group-hover:scale-105">
        <Play size={28} fill="currentColor" strokeWidth={1.75} aria-hidden className="ml-1" />
      </span>
      <span className="mt-4 text-lg font-semibold">Tonton video demo</span>
      <span className="text-sm text-jejak-redup">{player ? `Dimuat dari ${siteName} sesudah ditekan` : `Dibuka di ${siteName}`}</span>
    </a>
  );
}
