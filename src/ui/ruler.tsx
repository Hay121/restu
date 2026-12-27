import { useId } from "react";
import { CONTROL } from "./control";

const ORDER = ["auto", "ask", "deny"] as const;

// Rentang nilai yang dipegang satu kendali. upTo null berarti tanpa batas atas.
export type Zone = { control: (typeof ORDER)[number]; from: number; upTo: number | null };

type Handle = {
  label: string;
  value: number;
  text: string; // Nilainya di label penanda, misalnya "15%".
  spokenText?: string; // Bila cara menyebutnya lain, misalnya "15 persen".
  min?: number;
  isFocused?: boolean; // Fokusnya pindah ke sini saat mistarnya muncul.
  onChange: (value: number) => void;
};
type Props = {
  zones: Zone[];
  max: number;
  step: number;
  scale: (value: number) => string; // Angka pendek di bawah garis ukurnya.
  upper?: Handle; // Penanda dengan label di atas mistar.
  lower?: Handle; // Penanda kedua, labelnya di bawah.
  className?: string;
};

// Mistar wewenang: sampai nilai berapa Restu boleh sendiri, bertanya, dan dilarang. Yang digeser penandanya, yaitu
// <input type="range"> yang tidak terlihat di atas gambarnya, jadi papan ketik dan pembaca layar bekerja seperti biasa.
export function Ruler({ zones, max, step, scale, upper, lower, className = "" }: Props) {
  return (
    <div className={`relative touch-pan-y select-none [--lebar-bingkai:1.75rem] [--lebar-jari:3.25rem] ${upper ? "pt-9" : ""} ${lower ? "pb-9" : ""} ${className}`}>
      <div aria-hidden className="relative h-14 rounded-s bg-[#fff] bayang-kertas">
        <Zones zones={zones} max={max} isCentred={lower !== undefined} />
        <Scale max={max} step={step} scale={scale} markers={[upper, lower].flatMap((marker) => marker?.value ?? [])} />
      </div>
      {upper && <Marker {...upper} max={max} step={step} isShared={lower !== undefined} side="upper" />}
      {lower && <Marker {...lower} max={max} step={step} isShared={upper !== undefined} side="lower" />}
    </div>
  );
}

// Ketiga warnanya selalu dirender, supaya batasnya bergeser halus. Mistarnya setengah lebar penanda lebih panjang dari
// garis ukurnya di tiap ujung, jadi wilayah pertama dan terakhir ikut dipanjangkan. isCentred: penandanya dua, jadi nama
// wilayahnya di tengah dan ikonnya mengalah bila sempit, supaya tidak tertutup.
function Zones({ zones, max, isCentred }: Pick<Props, "zones" | "max"> & { isCentred: boolean }) {
  const last = zones.at(-1)?.control;
  return (
    <div className="flex h-6.5 overflow-hidden rounded-t-s text-xs font-bold">
      {ORDER.map((control) => {
        const zone = zones.find((other) => other.control === control);
        const part = zone ? (Math.min(zone.upTo ?? max, max) - Math.min(zone.from, max)) / max : 0;
        const ends = zone ? (zone.from === 0 ? 1 : 0) + (control === last ? 1 : 0) : 0;
        const { icon: Icon, label, fill } = CONTROL[control];
        return (
          <div
            key={control}
            style={{ flexBasis: `calc((100% - var(--lebar-jari)) * ${part} + var(--lebar-jari) / 2 * ${ends})` }}
            className={`@container shrink-0 grow-0 overflow-hidden motion-safe:transition-[flex-basis] motion-safe:duration-200 motion-safe:ease-out ${fill}`}
          >
            {/* Labelnya hanya tampil bila muat utuh. */}
            <p className={`hidden h-full items-center gap-1.5 px-3 whitespace-nowrap @min-[1.75rem]:flex ${isCentred ? "justify-center" : control === "auto" ? "" : "justify-end"}`}>
              <Icon size={15} strokeWidth={2} className={isCentred ? "@max-[3rem]:hidden @min-[6rem]:@max-[7.75rem]:hidden" : ""} />
              <span className="hidden @min-[6rem]:inline">{label}</span>
            </p>
          </div>
        );
      })}
    </div>
  );
}

// markers: nilai di bawah tiap penanda. Angka yang akan tercoret bingkainya disembunyikan; nilainya sendiri sudah ada di label
// penandanya. Caranya, tempat angka itu hanya selebar jarak ke bingkainya, dan yang tidak muat turun ke baris yang terpotong.
function Scale({ max, step, scale, markers }: Pick<Props, "max" | "step" | "scale"> & { markers: number[] }) {
  const count = Math.round(max / step);
  const every = count <= 12 ? 2 : count <= 32 ? 5 : 10; // Jarak antarangka, dihitung dalam garis.
  const marks = Array.from({ length: count + 1 }, (_, index) => index);
  const lines = (isLong: boolean) => marks.filter((index) => (index % 5 === 0) === isLong).map((index) => `M${index} 0v1`).join("");
  return (
    <div className="@container absolute inset-x-[calc(var(--lebar-jari)/2)] top-6.5 bottom-0">
      <svg viewBox={`0 0 ${count} 1`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-1.5 w-full overflow-visible stroke-garis-kuat">
        <path d={lines(false)} vectorEffect="non-scaling-stroke" />
      </svg>
      <svg viewBox={`0 0 ${count} 1`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[9px] w-full overflow-visible stroke-tinta stroke-[1.5]">
        <path d={lines(true)} vectorEffect="non-scaling-stroke" />
      </svg>
      {marks
        .filter((index) => index % every === 0)
        .map((index) => {
          const distance = Math.min(...markers.map((value) => Math.abs(value - index * step) / max));
          const width = Number.isFinite(distance) ? `min(var(--lebar-jari), ${distance * 200}cqi - var(--lebar-bingkai) - 0.75rem)` : undefined;
          return (
            // Di mistar yang sempit angkanya selang-seling, supaya tidak bertumpuk saat hurufnya dibesarkan.
            <span
              key={index}
              style={{ left: `${(index / count) * 100}%`, width }}
              className={`absolute top-2.5 flex h-4 w-max -translate-x-1/2 flex-wrap justify-center overflow-hidden text-xs font-bold tabular-nums ${(index / every) % 2 === 1 ? "@max-[12rem]:hidden" : ""}`}
            >
              <span className="h-4 w-px" />
              <span className="whitespace-nowrap">{scale(index * step)}</span>
            </span>
          );
        })}
    </div>
  );
}

// Bingkai penandanya menonjol 0,4375rem melewati mistar. Bila penandanya dua, ia berhenti sebelum label penanda satunya.
const SIDE = {
  upper: { input: "top-0", whole: "top-0 -bottom-[0.4375rem]", shared: "top-0 bottom-[1.8125rem]", box: "top-[2.125rem] bottom-0 border-t-[5px]", tab: "top-0 rounded-t-[6px]" },
  lower: { input: "bottom-0", whole: "bottom-0 -top-[0.4375rem]", shared: "bottom-0 top-[1.8125rem]", box: "top-0 bottom-[2.125rem] border-b-[5px]", tab: "bottom-0 rounded-b-[6px]" },
};

// isShared: ada dua penanda, jadi masing-masing hanya menerima jari di paruhnya sendiri.
function Marker({ label, value, text, spokenText = text, min = 0, max, step, isFocused, onChange, isShared, side }: Handle & Pick<Props, "max" | "step"> & { isShared: boolean; side: keyof typeof SIDE }) {
  const id = useId();
  const look = SIDE[side];
  // Garis ukurnya selalu mulai dari nol. Bila nilai terkecilnya bukan nol, isiannya mulai di garis nilai itu.
  const start = `(100% - var(--lebar-jari)) * ${min / max}`;
  return (
    // Dibungkus, supaya garis fokus satu penanda tidak ikut menandai penanda sesudahnya.
    <div className="contents">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        autoFocus={isFocused}
        aria-valuetext={spokenText}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        style={{ left: `calc(${start})`, width: `calc(100% - ${start})` }}
        className={`geser peer absolute z-10 scroll-mt-64 scroll-mb-44 cursor-grab active:cursor-grabbing ${look.input} ${isShared ? "h-16" : "h-full"}`}
      />
      <span
        aria-hidden
        style={{ left: `calc((100% - var(--lebar-jari)) * ${value / max})` }}
        className={`pointer-events-none absolute w-(--lebar-jari) outline-offset-3 outline-tinta peer-focus-visible:[&>span:first-child]:outline-3 ${isShared ? look.shared : look.whole}`}
      >
        <span
          className={`absolute left-1/2 w-(--lebar-bingkai) -translate-x-1/2 rounded-[5px] border-3 border-tinta outline-offset-2 outline-tinta before:absolute before:top-0 before:left-1/2 before:h-[2.125rem] before:w-0.5 before:-translate-x-1/2 before:bg-tinta ${look.box}`}
        />
        <span className={`absolute left-1/2 h-[2.125rem] min-w-[3.875rem] -translate-x-1/2 bg-tinta px-2.5 text-center text-lg leading-[2.125rem] font-extrabold tracking-[-0.03em] whitespace-nowrap text-kertas tabular-nums ${look.tab}`}>
          {text}
        </span>
      </span>
    </div>
  );
}
