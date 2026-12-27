"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { MissionTemplate } from "@/domain/demo/scenarios";
import { viewAt, type Recording } from "@/lib/recording";
import { captionOf } from "@/ui/stage/caption";
import { Desk } from "@/ui/stage/desk";
import { StagePanels, type Tab } from "@/ui/stage/panels";
import { Phone } from "@/ui/stage/phone";
import { TracePanel } from "@/ui/stage/trace-panel";
import { TourControls } from "./controls";
import { busiestTab } from "./follow";
import { RecordingNote } from "./recording-note";

export type Part = {
  title: string;
  intro: string; // Kalimat penjelas sebelum ada yang terjadi.
  message?: string; // Yang akan dikirim pelanggan.
  command?: string; // Yang akan diperintahkan pemilik.
  recording: Recording<StageView>;
};

type Props = { parts: Part[]; storeName: string; ownerName: string; missions: readonly MissionTemplate[]; children: ReactNode };

// Waktu sebelum pindah dari sebuah panel, supaya yang baru terjadi di sana sempat terlihat. Di meja pemilik, capnya.
const HOLD_MS: Record<Tab, number> = { phone: 1_200, desk: 2_600, trace: 900 };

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
export function TourPlayer({ parts, storeName, ownerName, missions, children }: Props) {
  const [{ chosen, round, index }, setPlace] = useState({ chosen: 0, round: 0, index: 0 }); // index: perubahan terakhir yang sudah tampil.
  const [isPlaying, setPlaying] = useState(true);
  const [tab, setTab] = useState<Tab>("phone");
  const [isFollowing, setFollowing] = useState(true); // Sampai penontonnya memilih panelnya sendiri.
  const playButton = useRef<HTMLButtonElement>(null);
  const unused = useRef<HTMLButtonElement>(null);

  const part = parts[chosen] as Part;
  const { frames } = part.recording;
  const stage = viewAt(frames, index);
  const customerName = stage.contents.customers.find(({ id }) => id === stage.customerId)?.name ?? "";
  const now = frames[index]?.at ?? 0;
  const next = frames[index + 1]?.at;
  useEffect(() => {
    if (!isPlaying || next === undefined) return;
    const timer = setTimeout(() => setPlace((place) => ({ ...place, index: place.index + 1 })), next - now);
    return () => clearTimeout(timer);
  }, [isPlaying, round, now, next]);

  const busiest = busiestTab(stage, part.command !== undefined);
  const newest = useRef(busiest);
  useEffect(() => {
    newest.current = busiest;
  }, [busiest]);
  const isLeaving = isFollowing && isPlaying && index > 0 && busiest !== tab;
  useEffect(() => {
    if (!isLeaving) return;
    const timer = setTimeout(() => setTab(newest.current), HOLD_MS[tab]);
    return () => clearTimeout(timer);
  }, [isLeaving, tab]);

  function open(chosenTab: Tab) {
    setTab(chosenTab);
    setFollowing(false);
  }

  function start(position: number) {
    setPlace({ chosen: position, round: round + 1, index: 0 });
    setPlaying(true);
    setFollowing(true);
    setTab(parts[position]?.command ? "desk" : "phone");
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
          sendRef={unused}
          draft={index === 0 ? (part.message ?? "") : ""}
          onDraft={nothing}
          onSend={nothing}
          isSending={false}
          proof="unavailable"
          onProof={nothing}
          emptyHint=""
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
          act={async () => null}
          onOpenChat={nothing}
          mission={{ templates: missions, text: index === 0 ? (part.command ?? "") : "", onText: nothing, sendRef: unused }}
          isReplay
        />
      </ToLookAt>
    ),
    trace: <TracePanel {...stage} isLoading={false} isReplay />,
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
