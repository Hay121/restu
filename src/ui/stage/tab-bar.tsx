import { Smartphone, Stamp, Store, type LucideIcon } from "lucide-react";
import { useState } from "react";

// Urutannya sama dengan urutan ceritanya: pelanggan menulis, Restu bekerja, pemilik memutuskan.
const TABS = { phone: ["Pelanggan", Smartphone], restu: ["Restu", Stamp], desk: ["Pemilik", Store] } satisfies Record<string, [string, LucideIcon]>;
export type Tab = keyof typeof TABS;
export const tabs = Object.keys(TABS) as Tab[];

type Props = {
  tab: Tab;
  onTab: (tab: Tab) => void;
  events: Record<Tab, string[]>;
  waiting: number; // Yang ditunggu dari pemilik, sama dengan yang disebut di bilah panggilannya.
};

// Menu di dasar layar ponsel, serupa dengan yang di konsol (src/ui/console/nav.tsx). Hanya yang menunggu pemilik yang diberi
// angka. Kabar baru cukup titik; yang sudah dilihat dicatat saat tabnya ditinggalkan.
export function TabBar({ tab, onTab, events, waiting }: Props) {
  const [seen, setSeen] = useState(events);
  const [current, setCurrent] = useState(tab);
  if (tab !== current) {
    setSeen({ ...seen, [current]: events[current] });
    setCurrent(tab);
  }
  return (
    <div role="group" aria-label="Pilih panel" className="sticky bottom-0 z-20 grid shrink-0 grid-cols-3 bg-tinta px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
      {tabs.map((name) => {
        const [label, Icon] = TABS[name];
        const isWaiting = name === "desk" && waiting > 0;
        const count = isWaiting ? waiting : name === tab ? 0 : events[name].filter((event) => !seen[name].includes(event)).length;
        return (
          <button
            key={name}
            type="button"
            aria-pressed={name === tab}
            onClick={() => onTab(name)}
            className="group mb-[6px] flex h-[64px] cursor-pointer flex-col items-center justify-center gap-[4px] rounded-b-[16px] text-[min(0.8125rem,3.5vw)] leading-[min(1.5em,31px)] font-semibold text-tinta-pudar -outline-offset-5 outline-kertas aria-pressed:bg-meja aria-pressed:font-extrabold aria-pressed:text-tinta aria-pressed:outline-tinta"
          >
            {label}
            <span className="relative order-first">
              <Icon size={23} strokeWidth={1.9} aria-hidden />
              {count > 0 && (
                <span
                  className={`absolute grid place-items-center rounded-full text-[12px] leading-none font-extrabold text-tinta tabular-nums ring-[2.5px] ring-tinta group-aria-pressed:ring-meja ${isWaiting ? "top-[-8px] left-[17px] h-[20px] min-w-[20px] bg-tunggu-isi px-[4px]" : "top-[-3px] left-[20px] size-[10px] bg-kertas"}`}
                >
                  {isWaiting && count}
                  <span className="sr-only">{isWaiting ? " menunggu kamu" : `${count} kabar baru`}</span>
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
