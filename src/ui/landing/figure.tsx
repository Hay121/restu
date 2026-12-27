import type { CSSProperties, RefObject } from "react";
import { Restu, type Mood } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import { StartDemoButton } from "@/ui/start-demo-button";
import { FORM, restuSays, type Play } from "./story";

function moodOf({ step, percent, isApproved }: Play): Mood {
  if (step === "asking") {
    if (percent > FORM.value) return "puzzled";
    return percent > FORM.autoMax ? "asking" : "calm";
  }
  return isApproved || step === "done" ? "happy" : "calm";
}

// Di ponsel sosoknya di kiri balon, di layar lebar di bawahnya.
const TAIL_BELOW = "@6xl:before:top-full @6xl:before:right-auto @6xl:before:left-24 @6xl:before:-mt-px @6xl:before:h-3.5 @6xl:before:w-6 @6xl:before:translate-y-0 @6xl:before:[clip-path:polygon(0_0,100%_0,25%_100%)]";

type Props = { play: Play; path: CSSProperties | undefined; figureRef: RefObject<HTMLDivElement | null> };

// Restu berdiri di sebelah notanya, bertanya, lalu sendiri yang mengecapnya: badannya memang cap kayu.
export function Figure({ play, path, figureRef }: Props) {
  const isAway = play.step === "stamping";
  return (
    <div className="relative z-20 flex flex-wrap items-center gap-4 @6xl:flex-col @6xl:flex-nowrap @6xl:items-start @6xl:justify-end @6xl:gap-3.5">
      <div className="relative order-1 shrink-0 @6xl:order-2 @6xl:self-center">
        <span aria-hidden className={`absolute inset-x-1 bottom-0 h-[9%] translate-x-1.5 translate-y-1 rounded-[50%] bg-tinta/45 blur-[5px] motion-safe:transition-opacity motion-safe:duration-300 ${isAway ? "opacity-30" : ""}`} />
        <div ref={figureRef} style={path} className={`relative origin-[50%_95.5%] ${isAway && path ? "motion-safe:animate-mengecap" : ""}`}>
          <Restu mood={moodOf(play)} className="h-25 @6xl:h-71" />
        </div>
      </div>
      <div className={`order-2 min-w-0 flex-1 basis-40 @6xl:order-1 @6xl:flex-none ${isAway ? "invisible" : ""}`}>
        {/* key: balonnya muncul lagi saat ucapannya berganti, tetapi tidak selagi mistarnya digeser. */}
        <Bubble key={play.step} tail="left" className={`px-4.5 py-3 @6xl:px-5 @6xl:py-3.5 ${play.step === "asking" ? "" : "motion-safe:animate-taruh"} ${TAIL_BELOW}`}>
          <p className="text-lg leading-snug font-bold text-balance">{restuSays(play)}</p>
          {play.step === "done" && (
            <div className="mt-3 mb-0.5 max-md:hidden">
              <StartDemoButton isSmall />
            </div>
          )}
        </Bubble>
      </div>
    </div>
  );
}
