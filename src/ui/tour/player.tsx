"use client";

import { ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StageView } from "@/agent/trace/stage";
import type { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { viewAt, type Recording } from "@/lib/recording";
import { captionOf } from "@/ui/stage/caption";
import { Desk } from "@/ui/stage/desk";
import { StagePanels, type Tab } from "@/ui/stage/panels";
import { Phone } from "@/ui/stage/phone";
import { TracePanel } from "@/ui/stage/trace-panel";
import { RecordingNote } from "./recording-note";

export type Part = {
  title: string;
  intro: string; // Kalimat penjelas sebelum ada yang terjadi.
  message?: string; // Yang akan dikirim pelanggan.
  command?: string; // Yang akan diperintahkan pemilik.
  recording: Recording<StageView>;
};

type Props = { parts: Part[]; storeName: string; ownerName: string; missions: typeof MISSION_TEMPLATES; children: ReactNode };

// Panel yang hanya untuk dilihat: tombol dan isiannya tidak bisa dipakai.
const ToLookAt = ({ children }: { children: ReactNode }) => (
  <fieldset disabled className="contents [&_button]:cursor-default">
    {children}
  </fieldset>
);

const BUTTON = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-m px-4 text-sm font-semibold";
const nothing = () => {};

// Mode Tur (PRD §6.12): memutar rekaman di panel yang sama dengan Panggung, dengan jeda yang sama seperti saat direkam.
// Tidak menghubungi server sama sekali, jadi tetap berjalan saat AI, basis data, atau servernya bermasalah.
export function TourPlayer({ parts, storeName, ownerName, missions, children }: Props) {
  const [{ chosen, round, index }, setPlace] = useState({ chosen: 0, round: 0, index: 0 }); // index: perubahan terakhir yang sudah tampil.
  const [isPlaying, setPlaying] = useState(true);
  const [tab, setTab] = useState<Tab>("phone");
  const playButton = useRef<HTMLButtonElement>(null);
  const unused = useRef<HTMLButtonElement>(null);

  const part = parts[chosen] as Part;
  const following = parts[chosen + 1];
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

  function start(position: number) {
    setPlace({ chosen: position, round: round + 1, index: 0 });
    setPlaying(true);
    setTab(parts[position]?.command ? "desk" : "phone");
  }

  // Tombolnya hilang begitu ditekan, jadi fokusnya dipindahkan. Yang memilih dari daftar tetap berada di daftarnya.
  function continueTour() {
    start(chosen + 1);
    playButton.current?.focus();
  }

  const isOver = next === undefined;
  const [Icon, label] = isOver ? [RotateCcw, "Putar lagi"] : isPlaying ? [Pause, "Hentikan sebentar"] : [Play, "Lanjutkan"];
  const panels: Record<Tab, ReactNode> = {
    phone: (
      <ToLookAt>
        <Phone
          storeName={storeName}
          customerName={customerName}
          chat={stage.chat}
          isTakenOver={false}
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
        />
      </ToLookAt>
    ),
    trace: <TracePanel runs={stage.runs} isLoading={false} />,
  };

  return (
    <div className="flex flex-col gap-3 pt-3 lg:h-dvh lg:max-h-240 lg:min-h-160 lg:pb-5">
      {children}
      <RecordingNote {...part.recording} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 items-center gap-2 text-sm max-sm:flex-1">
          <span className="max-sm:sr-only">Bagian</span>
          <select value={chosen} onChange={(event) => start(Number(event.target.value))} className="min-h-11 min-w-0 rounded-m border border-garis-kuat bg-permukaan px-3 text-base font-semibold max-sm:w-full">
            {parts.map(({ title }, position) => (
              <option key={title} value={position}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <button ref={playButton} type="button" onClick={() => (isOver ? start(chosen) : setPlaying(!isPlaying))} className={`${BUTTON} border border-garis-kuat bg-permukaan hover:bg-manual-lembut`}>
          <Icon size={16} strokeWidth={1.75} aria-hidden /> <span className="max-sm:sr-only">{label}</span>
        </button>
        {isOver && following && (
          <button type="button" onClick={continueTour} className={`${BUTTON} bg-tinta text-kertas max-sm:basis-full max-sm:justify-center`}>
            Lanjut: {following.title} <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
          </button>
        )}
        <progress
          aria-label="Kemajuan tayangan"
          max={frames.at(-1)?.at}
          value={now}
          className="h-1.5 min-w-32 flex-1 appearance-none max-sm:basis-full overflow-hidden rounded-s bg-garis [&::-moz-progress-bar]:bg-tinta [&::-webkit-progress-bar]:bg-garis [&::-webkit-progress-value]:bg-tinta"
        />
      </div>
      {/* Tiap bagian dimulai dengan layar yang benar-benar baru: gulungan, hitungan di tab, dan teks penjelasnya. */}
      <StagePanels key={round} stage={stage} panels={panels} tab={tab} onTab={setTab} countsFrom="" caption={index === 0 ? part.intro : captionOf(stage)} onAnswer={() => setTab("desk")} />
    </div>
  );
}
