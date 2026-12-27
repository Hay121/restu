"use client";

import { CirclePause, ZapOff } from "lucide-react";
import type { ReactNode } from "react";
import type { StageView } from "@/agent/trace/stage";
import { CaptionBar } from "@/ui/caption-bar";
import { CallBar } from "./call-bar";
import { askingSentence, pausedNote } from "./sentences";
import { TabBar, tabs, type Tab } from "./tab-bar";

export type { Tab } from "./tab-bar";

type Props = {
  stage: StageView;
  panels: Record<Tab, ReactNode>;
  tab: Tab;
  onTab: (tab: Tab) => void;
  countsFrom: string; // Hitungan kejadian baru di tiap tab dimulai lagi begitu ini berganti.
  caption: string | null; // Teks penjelas. null: tidak ditampilkan.
  onAnswer: (customerId: string | null) => void;
  children?: ReactNode; // Di atas panelnya.
};

// Meja di atas kolom lain, karena rangkap dan capnya melayang ke samping. Di ponsel obrolan dan mejanya selebar layar.
const PLACE: Record<Tab, string> = { phone: "", desk: "lg:relative lg:z-10", trace: "max-lg:px-3.5" };

// Ketiga panel berdampingan di layar lebar, dan satu per satu lewat tab di ponsel. Dipakai Panggung dan Mode Tur. Induknya
// diberi jarak samping px-5; di ponsel panelnya memakai seluruh lebar layar.
export function StagePanels({ stage, panels, tab, onTab, countsFrom, caption, onAnswer, children }: Props) {
  const { agent, chat, approvals, awaitingReply, orders, runs } = stage;
  const pending = approvals.filter(({ status }) => status === "pending");
  return (
    // Di ponsel setinggi layar, atau menyusut bila berbagi layar dengan kepala halamannya. Tinggi terkecilnya 400 px, dan
    // bertambah lebih cepat daripada hurufnya, supaya isi panelnya tetap kebagian tempat saat hurufnya dibesarkan.
    <div className="@container flex h-dvh min-h-[calc(60rem-560px)] flex-col wrap-break-word max-lg:-mx-5 lg:h-auto lg:min-h-0 lg:flex-1">
      <div className="grid shrink-0 grid-cols-1 gap-2 pb-2 empty:hidden max-lg:px-3.5 lg:pt-1.5">
        {children}
        {agent.isPaused && caption === null && <PausedNote {...agent} />}
        {caption !== null && <CaptionBar text={caption} />}
      </div>
      {tab !== "desk" && <CallBar pending={pending} awaitingReply={awaitingReply} onAnswer={onAnswer} />}
      {/* Di layar lebar semuanya sudah terlihat. Untuk pembaca layar, kalimatnya selalu dibacakan. */}
      <p role="status" className="sr-only">
        {[agent.isPaused ? pausedNote(agent) : "", ...pending.map(askingSentence), ...awaitingReply.map(({ customerName: name }) => `${name} menunggu balasanmu.`)].join(" ")}
      </p>
      {/* Panel yang tabnya tertutup tidak tampak tetapi tetap punya ukuran, jadi Jejak tetap mengikuti langkah terbaru. */}
      <div className="relative min-h-0 flex-1 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)_17.5rem] lg:grid-rows-1 lg:gap-x-6 xl:grid-cols-[minmax(19.75rem,0.9fr)_minmax(0,1.35fr)_minmax(22.25rem,1fr)] xl:gap-x-11.5">
        {tabs.map((name) => (
          <div key={name} className={`h-full min-h-0 min-w-0 ${PLACE[name]} ${name === tab ? "" : "max-lg:invisible max-lg:absolute max-lg:inset-0"}`}>
            {panels[name]}
          </div>
        ))}
      </div>
      <TabBar
        key={countsFrom}
        tab={tab}
        onTab={onTab}
        waiting={pending.length || awaitingReply.length}
        events={{
          phone: chat.map((message) => message.id),
          desk: [
            ...approvals.map((approval) => `${approval.id}-${approval.status}`),
            ...awaitingReply.map((customer) => `${customer.customerId}-menunggu`),
            ...orders.map((order) => `${order.code}-${order.status}`),
            ...runs.filter((run) => run.finishedAt).map((run) => run.id),
          ],
          trace: runs.flatMap((run) => run.events.map((event) => `${run.id}-${event.id}`)),
        }}
      />
    </div>
  );
}

// Untuk mata. Pembaca layar mendapat kalimat yang sama dari baris statusnya.
function PausedNote(agent: StageView["agent"]) {
  const Icon = agent.blownBecause ? ZapOff : CirclePause;
  return (
    <p aria-hidden className={`flex items-center gap-2.5 px-4 py-2.5 text-sm font-bold text-kertas shadow-kertas ${agent.blownBecause ? "bg-tolak" : "bg-manual"}`}>
      <Icon size={20} strokeWidth={2} className="shrink-0" /> {pausedNote(agent)}
    </p>
  );
}
