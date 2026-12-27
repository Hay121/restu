import { Hourglass, MoveHorizontal, RotateCcw, Stamp } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import { CarbonCopies, TearStrip } from "@/ui/paper/slip";
import { Ruler } from "@/ui/ruler";
import { DiscountNote, DiscountTotal } from "@/ui/stage/impact";
import { StampMark } from "@/ui/stamp/stamp-mark";
import { FORM, ORDER_CODE, OWNER, verdictOf, type Play } from "./story";
import { HIT_AT_MS } from "./use-play";

const AT_HIT = { animationDelay: `${HIT_AT_MS}ms` };
const ZONES = [
  { control: "auto" as const, from: 0, upTo: FORM.autoMax },
  { control: "ask" as const, from: FORM.autoMax, upTo: FORM.max },
];

const LINK = "inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-bold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]";

type Props = {
  play: Play;
  isReplay: boolean;
  stampRef: RefObject<HTMLDivElement | null>;
  onPercent: (percent: number) => void;
  onDecide: (isApproved: boolean) => void;
  onRestart: () => void;
  onSeeReply: () => void;
};

// Kartu Restu yang bisa dimainkan: nota, mistar, dan hitungannya sama dengan yang dipakai di dalam aplikasinya.
export function RequestNote({ play, isReplay, stampRef, onPercent, onDecide, onRestart, onSeeReply }: Props) {
  const { step, percent, isApproved } = play;
  const isAsking = step === "asking";
  const isStamped = !isAsking && step !== "stamping";
  const title = useRef<HTMLHeadingElement>(null);
  // Tombol yang ditekan hilang, jadi fokusnya dipindahkan ke judul notanya.
  useEffect(() => {
    if (!isAsking) title.current?.focus({ preventScroll: true });
  }, [isAsking]);

  return (
    <div className={`relative isolate mr-2.5 mb-2.5 ${step === "stamping" ? "motion-safe:animate-hentak" : ""}`} style={AT_HIT}>
      <Copies step={step} />
      <div className={`relative ${isAsking ? "" : "z-10"}`}>
        <div aria-hidden={!isAsking} className={isAsking ? "" : "[clip-path:inset(0_0_0.625rem)] motion-safe:animate-lepas motion-reduce:invisible"}>
          <TearStrip className="bg-tunggu-isi text-tinta">
            <span className="inline-flex items-center gap-2 text-base font-extrabold">
              <Hourglass size={19} strokeWidth={2.1} aria-hidden /> Perlu restu
            </span>
            <span>
              27 menit<span className="max-md:hidden">, lalu batal otomatis</span>
              <span className="md:hidden"> lagi</span>
            </span>
          </TearStrip>
        </div>
        {!isAsking && <span aria-hidden className="lubang-atas absolute inset-x-0 bottom-0 h-2.5 bg-kertas" />}
      </div>

      <div className="@container relative bg-kertas px-5 pt-1.5 pb-4 shadow-kertas max-md:px-4">
        <h3 ref={title} tabIndex={-1} className="text-lg leading-snug font-bold">
          Beri diskon {percent}% untuk <span className="max-md:hidden">pesanan </span>
          <span className="whitespace-nowrap">{ORDER_CODE}</span>
        </h3>
        {/* Di ponsel rinciannya mengalah, dan di laptop yang sangat pendek marginnya, supaya mistar dan tombolnya kelihatan. */}
        <div className="max-md:[&>dl,&>p]:hidden xl:[@media(max-height:43rem)]:[&>p]:hidden">
          <DiscountNote form={FORM} percent={percent}>
            <DiscountTotal form={FORM} percent={percent} />
          </DiscountNote>
        </div>
        {/* Tingginya tetap, jadi kertasnya tidak berubah saat tombolnya diganti cap. */}
        <div className="flex min-h-52 flex-col justify-between xl:[@media(max-height:47rem)]:min-h-48">
          {isAsking ? (
            <Controls percent={percent} isReplay={isReplay} onPercent={onPercent} onDecide={onDecide} />
          ) : (
            <div className="grid grow place-items-center py-3">
              <div ref={stampRef} className="relative">
                <div style={AT_HIT} className={step === "stamping" ? "motion-safe:animate-cap" : ""}>
                  <StampMark isApproved={isApproved} {...OWNER} className="w-64 max-w-[74cqi]" />
                </div>
                {step === "stamping" && <Splash />}
              </div>
            </div>
          )}
          <div className={isAsking ? "" : `flex flex-wrap items-center justify-between gap-x-4 border-t-[1.5px] pt-1.5 ${isStamped ? "border-garis" : "border-transparent"}`}>
            <p role="status" className="font-bold max-md:basis-full md:flex-1">
              {isStamped && verdictOf(play)}
            </p>
            {!isAsking && (
              <>
                <button type="button" onClick={onSeeReply} className={`${LINK} md:hidden ${isStamped ? "" : "invisible"}`}>
                  Lihat balasan Restu
                </button>
                <button type="button" onClick={onRestart} className={`${LINK} ${isStamped ? "" : "invisible"}`}>
                  <RotateCcw size={17} strokeWidth={2.2} aria-hidden /> Ulangi
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const TIGHT = "xl:[@media(max-height:47rem)]:mt-4"; // Laptop yang layarnya pendek.

type ControlsProps = Pick<Props, "isReplay" | "onPercent" | "onDecide"> & { percent: number };

function Controls({ percent, isReplay, onPercent, onDecide }: ControlsProps) {
  return (
    <>
      <div className={`relative mt-7 max-md:mt-4 ${TIGHT}`}>
        <Ruler
          zones={ZONES}
          max={FORM.max}
          step={1}
          scale={(value) => `${value}%`}
          upper={{ label: "Diskon untuk Dimas", value: percent, text: `${percent}%`, spokenText: `${percent} persen`, min: 1, isFocused: isReplay, onChange: onPercent }}
          className="-mx-7 max-md:-mx-6"
        />
        {percent === FORM.value && (
          <p className="pointer-events-none absolute top-1.5 left-0 flex items-center gap-1.5 text-sm font-bold @max-[13rem]:hidden">
            <MoveHorizontal size={18} strokeWidth={2.2} aria-hidden />
            <span>
              Coba geser<span className="max-md:hidden"> diskonnya</span>
            </span>
          </p>
        )}
      </div>
      <div className={`mt-6 flex gap-3 @max-[13rem]:flex-wrap max-md:mt-5 max-md:gap-2.5 ${TIGHT}`}>
        <button type="button" onClick={() => onDecide(true)} className="tombol tombol-setuju min-h-14 grow px-2 text-lg max-md:gap-2 max-md:text-base">
          <Stamp size={22} strokeWidth={2} aria-hidden className="shrink-0" /> Setujui diskon {percent}%
        </button>
        <button type="button" onClick={() => onDecide(false)} className="tombol tombol-polos min-h-14 text-lg max-md:px-4 max-md:text-base">
          Tolak
        </button>
      </div>
    </>
  );
}

// Garis-garis hentakan di sekeliling capnya, sekejap saat ia mendarat.
const Splash = () => (
  <svg viewBox="0 0 270 124" aria-hidden style={AT_HIT} className="invisible absolute inset-0 size-full -rotate-8 overflow-visible motion-safe:animate-percik">
    <path d="M-20 20-46 8M-24 62h-30M-20 104l-26 12M30 142l-8 24M100 144l-3 26M170 144l3 26M240 142l8 24M290 104l26 12M294 62h30M290 20l26-12" stroke="#0c2a26" strokeWidth="5" strokeLinecap="round" />
  </svg>
);

const LEAVING = "absolute inset-0 shadow-kertas motion-safe:animate-antar motion-reduce:hidden";

// Rangkap merah muda berangkat ke ponsel pelanggan, yang kuning ke Jejak. Di ponsel keduanya ada di bawah notanya.
function Copies({ step }: { step: Play["step"] }) {
  if (step === "asking" || step === "stamping") return <CarbonCopies />;
  if (step === "done") return null;
  return (
    <>
      <span aria-hidden className={`${LEAVING} -z-20 bg-arsip-tua [--ke-putar:8deg] [--ke-x:20%] [--ke-y:130%] @6xl:[--ke-x:84%] @6xl:[--ke-y:12%]`} />
      <span aria-hidden className={`${LEAVING} -z-10 bg-salinan [--ke-putar:-8deg] [--ke-x:0%] [--ke-y:110%] @6xl:[--ke-x:-134%] @6xl:[--ke-y:12%]`} />
    </>
  );
}
