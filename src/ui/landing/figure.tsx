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

// Di ponsel sosoknya di kiri balon, di layar yang lebih lebar di bawahnya. Di layar yang sangat sempit balonnya turun ke
// bawah sosoknya, jadi ekornya tidak menunjuk siapa pun.
const TAIL = "@max-[13.5rem]:before:hidden @4xl:before:top-full @4xl:before:right-auto @4xl:before:left-24 @4xl:before:-mt-px @4xl:before:h-3.5 @4xl:before:w-6 @4xl:before:translate-y-0 @4xl:before:[clip-path:polygon(0_0,100%_0,25%_100%)]";

// Restu berdiri di sebelah notanya, bertanya, lalu melompat dan mengecapnya, lihat src/ui/stamp.
export function Figure({ play }: { play: Play }) {
  const isAway = play.step === "stamping";
  return (
    <div className="relative z-20 flex flex-wrap items-center gap-4 @4xl:flex-col @4xl:flex-nowrap @4xl:items-start @4xl:justify-end @4xl:gap-3.5">
      <div className="relative order-1 shrink-0 @4xl:order-2 @4xl:self-center">
        <span aria-hidden className={`absolute inset-x-1 bottom-0 h-[9%] translate-x-1.5 translate-y-1 rounded-[50%] bg-tinta/45 blur-[5px] motion-safe:transition-opacity motion-safe:duration-300 ${isAway ? "opacity-30" : ""}`} />
        <Restu mood={moodOf(play)} className="relative h-25 @4xl:h-71" />
      </div>
      {/* Dinaikkan sedikit, supaya balon tiga baris tidak menempel di notanya. Tinggi barisnya tidak ikut berubah, jadi notanya
          diam selagi mistarnya digeser. */}
      <div className={`order-2 min-w-0 flex-1 basis-32 @max-4xl:-translate-y-2 @4xl:order-1 @4xl:flex-none ${isAway ? "invisible" : ""}`}>
        {/* key: balonnya muncul lagi saat ucapannya berganti, tetapi tidak selagi mistarnya digeser. */}
        <Bubble key={play.step} tail="left" className={`px-4.5 py-3 @4xl:px-5 @4xl:py-3.5 ${play.step === "asking" ? "" : "motion-safe:animate-taruh"} ${TAIL}`}>
          <p className="text-lg leading-snug font-bold text-balance @max-[15rem]:text-base">{restuSays(play)}</p>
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
