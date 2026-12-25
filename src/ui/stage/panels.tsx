"use client";

import { useState, type ReactNode, type Ref } from "react";
import type { StageView } from "@/agent/trace/stage";
import { CaptionBar } from "@/ui/caption-bar";
import { CallBar } from "./call-bar";
import { askingSentence, pausedNote } from "./sentences";

const TABS = { phone: "Pelanggan", desk: "Pemilik", trace: "Jejak" };
export type Tab = keyof typeof TABS;
const tabs = Object.keys(TABS) as Tab[];

type Props = {
  stage: StageView;
  panels: Record<Tab, ReactNode>;
  tab: Tab;
  onTab: (tab: Tab) => void;
  countsFrom: string; // Hitungan kejadian baru di tiap tab dimulai lagi begitu ini berganti.
  caption: string | null; // Teks penjelas. null: tidak ditampilkan.
  onAnswer: (customerId: string | null) => void;
  frameRef?: Ref<HTMLDivElement>;
  children?: ReactNode; // Di atas deretan tab.
};

// Ketiga panel berdampingan di layar lebar, dan satu per satu lewat tab di ponsel. Dipakai Panggung dan Mode Tur.
export function StagePanels({ stage, panels, tab, onTab, countsFrom, caption, onAnswer, frameRef, children }: Props) {
  const { agent, chat, approvals, awaitingReply, orders, runs } = stage;
  const pending = approvals.filter(({ status }) => status === "pending");
  return (
    // Di ponsel, status agen, deretan tab, dan satu panel bersama-sama setinggi layar. Tinggi terkecilnya 480 px, dan bertambah
    // lebih cepat daripada hurufnya, supaya isi panelnya tetap kebagian tempat saat hurufnya dibesarkan. Teks penjelas menambah tingginya.
    <div ref={frameRef} className={`@container flex h-[calc(100dvh-1.25rem)] ${caption === null ? "min-h-[calc(60rem-480px)]" : "min-h-[calc(75rem-640px)]"} scroll-mt-2 scroll-mb-3 flex-col gap-3 wrap-break-word lg:contents`}>
      {/* Alasnya menutup isi panel yang lewat di belakangnya saat halaman digulir. Lebarnya pas dengan jarak garis fokus. */}
      <div className="sticky top-1.5 z-10 grid grid-cols-1 gap-2 bg-kertas ring-6 ring-kertas @max-3xs:static lg:contents">
        {children}
        {agent.isPaused && caption === null && (
          <p aria-hidden className={`rounded-m px-4 py-2 text-sm font-semibold ${agent.blownBecause ? "bg-tolak-lembut text-tolak" : "bg-manual-lembut text-manual"}`}>
            {pausedNote(agent)}
          </p>
        )}
        <TabBar
          key={countsFrom}
          tab={tab}
          onTab={onTab}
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
        {/* Di layar lebar semuanya sudah terlihat. Untuk pembaca layar, kalimatnya selalu dibacakan. */}
        <p role="status" className="sr-only">
          {[agent.isPaused ? pausedNote(agent) : "", ...pending.map(askingSentence), ...awaitingReply.map(({ customerName: name }) => `${name} menunggu balasanmu.`)].join(" ")}
        </p>
        {caption !== null && <CaptionBar text={caption} />}
        {tab !== "desk" && <CallBar pending={pending} awaitingReply={awaitingReply} onAnswer={onAnswer} />}
      </div>
      {/* Panel yang tabnya tertutup tidak tampak tetapi tetap punya ukuran, jadi Jejak tetap mengikuti langkah terbaru. */}
      <div className="relative min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(19rem,1fr)_minmax(17rem,0.9fr)_minmax(22rem,1.3fr)] lg:grid-rows-1 lg:gap-4">
        {tabs.map((name) => (
          <div key={name} className={`h-full min-h-0 ${name === tab ? "" : "max-lg:invisible max-lg:absolute max-lg:inset-0"}`}>
            {panels[name]}
          </div>
        ))}
      </div>
    </div>
  );
}

type TabBarProps = { tab: Tab; onTab: (tab: Tab) => void; events: Record<Tab, string[]> };

// Angka di tab adalah kejadian yang belum sempat dilihat. Yang sudah dilihat dicatat saat tabnya ditinggalkan.
function TabBar({ tab, onTab, events }: TabBarProps) {
  const [seen, setSeen] = useState(events);
  const [current, setCurrent] = useState(tab);
  if (tab !== current) {
    setSeen({ ...seen, [current]: events[current] });
    setCurrent(tab);
  }
  return (
    <div role="group" aria-label="Pilih panel" className="flex flex-wrap gap-1 rounded-m bg-manual-lembut p-1 lg:hidden">
      {tabs.map((name) => {
        const news = name === tab ? 0 : events[name].filter((event) => !seen[name].includes(event)).length;
        return (
          <button
            key={name}
            type="button"
            aria-pressed={name === tab}
            onClick={() => onTab(name)}
            className="min-h-11 flex-1 cursor-pointer rounded-s font-semibold text-tinta-2 aria-pressed:bg-permukaan aria-pressed:text-tinta"
          >
            {TABS[name]}
            {news > 0 && (
              <span className="ml-1 inline-block rounded-s bg-tinta px-1 text-xs text-kertas">
                {news} <span className="sr-only">baru</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
