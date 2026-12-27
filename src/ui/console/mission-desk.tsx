"use client";

import { useRef, useState, type ReactNode } from "react";
import type { MissionTemplate } from "@/domain/demo/scenarios";
import { MissionBox } from "@/ui/mission-box";
import { useDraft } from "@/ui/use-draft";
import { useOwnerAct } from "./use-owner-act";

type Props = {
  customerId: string; // Untuk rute tombolnya, lihat useOwnerAct.
  storeSlug: string; // Untuk menyimpan ketikannya, lihat useDraft.
  templates: readonly MissionTemplate[];
  isBusy: boolean;
  children: ReactNode; // Misi terakhir.
};

// Kotak perintah dan misi terakhirnya. Misi yang berjalan tampil lebih dulu, dan tetap di sana selama halamannya terbuka
// supaya laporannya tidak bergeser begitu misinya selesai.
export function MissionDesk({ customerId, storeSlug, templates, isBusy, children }: Props) {
  const act = useOwnerAct(customerId);
  const latest = useRef<HTMLDivElement>(null);
  const [text, setText] = useDraft(storeSlug);
  const [isBoxFirst] = useState(text !== ""); // Perintahnya sudah ditulis sebelum halaman ini dibuka, misalnya oleh MissionLink.
  const [isMissionFirst, setMissionFirst] = useState(isBusy);
  if (isBusy && !isMissionFirst) setMissionFirst(true);

  // Perintahnya sudah menjadi misi, jadi fokusnya pindah ke judul misi itu.
  async function send(command: string) {
    const refusal = await act("missions", { text: command }, storeSlug);
    if (refusal === null) requestAnimationFrame(() => latest.current?.querySelector("h2")?.focus());
    return refusal;
  }

  const box = (
    <div key="perintah">
      <MissionBox templates={templates} isBusy={isBusy} text={text} onText={setText} onSend={send} isBoxFirst={isBoxFirst} />
    </div>
  );
  const mission = (
    <div key="misi" ref={latest} className="min-w-0">
      {children}
    </div>
  );
  return <div className="mt-4 grid grid-cols-1 gap-10">{isMissionFirst ? [mission, box] : [box, mission]}</div>;
}
