"use client";

import { useId, useRef, type ReactNode } from "react";
import { CustomerPhone } from "./customer-phone";
import { Figure } from "./figure";
import { RequestNote } from "./request-note";
import { TrailPaper } from "./trail-paper";
import { isCalm, usePlay } from "./use-play";

// Susunannya mengikuti lebar mejanya (@container) dalam rem, jadi ikut melonggar saat hurufnya dibesarkan. Di ponsel notanya
// yang pertama. Di tablet mendatar Restu pindah ke sebelah notanya, supaya tombolnya kelihatan tanpa menggulir. Di layar
// lebar ponselnya di kiri dan Jejaknya di kanan.
const DESK =
  "mt-4 grid grid-cols-1 gap-y-12 @2xl:grid-cols-2 @2xl:gap-x-10 @6xl:mt-4 @6xl:grid-cols-[1.06fr_2.55fr_1fr] @6xl:grid-rows-[auto_auto] @6xl:gap-x-7 @6xl:gap-y-0";
const PLACE = {
  middle:
    "z-10 @max-6xl:mx-auto @max-6xl:w-full @max-4xl:max-w-120 @2xl:col-span-2 @4xl:grid @4xl:grid-cols-[minmax(0,1fr)_25.5rem] @4xl:gap-x-2 @4xl:@max-6xl:max-w-184 @4xl:[&>:first-child]:col-start-2 @6xl:col-span-1 @6xl:col-start-2 @6xl:row-start-1",
  left: "@max-6xl:mx-auto @max-6xl:w-full @max-2xl:max-w-120 @2xl:@max-6xl:max-w-82 @6xl:col-start-1 @6xl:row-start-1 @6xl:-mr-7",
  right: "@max-6xl:mx-auto @max-6xl:w-full @max-2xl:max-w-120 @2xl:@max-6xl:max-w-82 @6xl:col-start-3 @6xl:row-start-1",
};

// Meja yang bisa dimainkan tanpa server: satu keputusan, dan akibatnya di ponsel pelanggan dan di Jejak.
export function Playground() {
  const { play, isReplay, setPercent, decide, restart } = usePlay();
  const phone = useRef<HTMLDivElement>(null);
  const hop = `h-full ${play.step === "stamping" ? "motion-safe:animate-lonjak" : ""}`;
  const showReply = () => phone.current?.scrollIntoView({ behavior: isCalm() ? "auto" : "smooth" });

  return (
    <div className="@container/meja">
      <div className={DESK}>
        <Value place="middle" title="Minta restu" text="Yang melewati batasmu berhenti di sini sampai kamu memutuskan.">
          <Figure play={play} />
          <RequestNote play={play} isReplay={isReplay} onPercent={setPercent} onDecide={decide} onRestart={restart} onSeeReply={showReply} />
        </Value>
        <Value place="left" title="Bekerja mandiri" text="Pesanan biasa selesai tanpa menunggumu, dari ongkir sampai tautan bayar.">
          <div ref={phone} className="h-full scroll-mt-4 @6xl:mr-7 @6xl:-rotate-1">
            <div className={hop}>
              <CustomerPhone play={play} />
            </div>
          </div>
        </Value>
        <Value place="right" title="Semua terekam" text="Tiap langkah punya alasan dan pelaku yang bisa kamu periksa kapan saja.">
          <div className="h-full @6xl:rotate-[0.7deg]">
            <div className={hop}>
              <TrailPaper play={play} />
            </div>
          </div>
        </Value>
      </div>
    </div>
  );
}

type ValueProps = { place: keyof typeof PLACE; title: string; text: string; children: ReactNode };

// Satu benda di meja, dengan nilai yang ditunjukkannya tertulis di bawahnya.
function Value({ place, title, text, children }: ValueProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`flex flex-col @6xl:row-span-2 @6xl:grid @6xl:grid-rows-subgrid ${PLACE[place]}`}>
      <div className="order-2 mt-4 @6xl:mt-3">
        <h2 id={id} className="text-xl font-extrabold">
          {title}
        </h2>
        <p className="mt-0.5 leading-snug @6xl:text-sm">{text}</p>
      </div>
      {children}
    </section>
  );
}
