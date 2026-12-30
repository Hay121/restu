"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StageView } from "@/agent/trace/stage";
import { viewAt, type Recording } from "@/lib/recording";
import { captionOf } from "@/ui/stage/caption";
import { Desk } from "@/ui/stage/desk";
import { StagePanels, type Tab } from "@/ui/stage/panels";
import { Phone } from "@/ui/stage/phone";
import { RestuPanel } from "@/ui/stage/restu-panel";
import { speechOf } from "@/ui/stage/speech";
import { useStoryTab } from "@/ui/stage/use-story-tab";
import { TourControls } from "./controls";
import { RecordingNote } from "./recording-note";

type Part = {
  title: string;
  intro: string; // Kalimat penjelas sebelum ada yang terjadi.
  message?: string; // Yang akan dikirim pelanggan.
  command?: string; // Yang akan diperintahkan pemilik.
  recording: Recording<StageView>;
};

type Props = { parts: Part[]; storeName: string; ownerName: string; children: ReactNode };

// Panel yang hanya untuk dilihat: tombol dan isiannya tidak bisa dipakai. Tombolnya rata seperti tercetak, karena di aplikasi
// ini yang menonjol berarti bisa ditekan.
const ToLookAt = ({ children }: { children: ReactNode }) => (
  <fieldset disabled className="contents [&_.tombol]:pointer-events-none [&_.tombol]:[--sisi:transparent] [&_button]:cursor-default">
    {children}
  </fieldset>
);

const nothing = () => {};

// Mode Tur (PRD §6.12): memutar rekaman di panel yang sama dengan Panggung, dengan jeda yang sama seperti saat direkam.
// Tidak menghubungi server sama sekali, jadi tetap berjalan saat AI, basis data, atau servernya bermasalah.
export function TourPlayer({ parts, storeName, ownerName, children }: Props) {
  const [{ chosen, round, index }, setPlace] = useState({ chosen: 0, round: 0, index: 0 }); // index: perubahan terakhir yang sudah tampil.
  const [isPlaying, setPlaying] = useState(true);
  const playButton = useRef<HTMLButtonElement>(null);
  const unused = useRef<HTMLButtonElement>(null);

  const part = parts[chosen] as Part;
  const { frames } = part.recording;
  const stage = viewAt(frames, index);
  const { tab, choose: open, followFrom } = useStoryTab(stage, { startsFollowing: true, isMoving: isPlaying && index > 0 });
  const customerName = stage.contents.customers.find(({ id }) => id === stage.customerId)?.name ?? "";
  const now = frames[index]?.at ?? 0;
  const next = frames[index + 1]?.at;
  useEffect(() => {
    if (!isPlaying || next === undefined) return;
    const timer = setTimeout(() => setPlace((place) => ({ ...place, index: place.index + 1 })), next - now);
    return () => clearTimeout(timer);
  }, [isPlaying, round, now, next]);

  function start(position: number) {
    setPlace({ chosen: position, round: round + 1, index: 0 });
    setPlaying(true);
    followFrom(parts[position]?.command ? "desk" : "phone");
  }

  // "Lanjut" hilang begitu ditekan, jadi fokusnya selalu dipindahkan ke tombol putar.
  function choose(position: number) {
    start(position);
    playButton.current?.focus();
  }

  const isOver = next === undefined;
  const panels: Record<Tab, ReactNode> = {
    phone: (
      <ToLookAt>
        <Phone
          storeName={storeName}
          customerName={customerName}
          chat={stage.chat}
          isTakenOver={false}
          isPaused={stage.agent.isPaused}
          activity={stage.activity}
          isLoading={false}
          isSlow={false}
          problem={null}
          next={{ ref: unused, move: { kind: "send" }, onPress: nothing }}
          draft={index === 0 ? (part.message ?? "") : ""}
          onDraft={nothing}
          onSend={nothing}
          isSending={false}
          proof="unavailable"
          onProof={nothing}
          isReplay
        />
      </ToLookAt>
    ),
    desk: (
      <ToLookAt>
        <Desk
          stage={stage}
          ownerName={ownerName}
          customerName={customerName}
          isLoading={false}
          freshId={null}
          decide={async () => null}
          act={async () => null}
          onOpenChat={nothing}
          command={index === 0 && part.command ? { text: part.command, onText: nothing, onSent: nothing, sendRef: unused } : undefined}
        />
      </ToLookAt>
    ),
    restu: <RestuPanel stage={stage} speech={speechOf({ stage, customerName, isLoading: false, freshId: null })} isLoading={false} isReplay />,
  };

  return (
    // Setinggi layar juga di ponsel, supaya balon terbaru langsung kelihatan. Panelnya menyusut sampai batas terkecilnya sendiri.
    <div className="flex h-dvh flex-col gap-2 pt-2 *:shrink-0 lg:gap-3 lg:pt-3 *:last:shrink lg:max-h-240 lg:min-h-160 lg:pb-5">
      {/* Di laptop keterangannya sebaris dengan logonya, supaya layar yang pendek tetap cukup untuk ketiga panelnya. */}
      <div className="grid grid-cols-1 gap-2 lg:flex lg:items-start lg:gap-6">
        {children}
        <div className="min-w-0 lg:grow">
          <RecordingNote {...part.recording} />
        </div>
      </div>
      <TourControls
        titles={parts.map(({ title }) => title)}
        chosen={chosen}
        done={isOver ? 1 : now / (frames.at(-1)?.at ?? 1)}
        isPlaying={isPlaying}
        onPlay={() => (isOver ? start(chosen) : setPlaying(!isPlaying))}
        onChoose={choose}
        playRef={playButton}
      />
      {/* Tiap bagian dimulai dengan layar yang benar-benar baru: gulungan, hitungan di tab, dan teks penjelasnya. */}
      <StagePanels key={round} stage={stage} panels={panels} tab={tab} onTab={open} countsFrom="" caption={index === 0 ? part.intro : captionOf(stage)} onAnswer={() => open("desk")} />
    </div>
  );
}
