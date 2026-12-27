import { ControlMark } from "@/ui/control";
import { PrintLine } from "@/ui/paper/printout";
import { ORDER_CODE, trailOf, type Play } from "./story";

const ALREADY_PRINTED = 2; // Kelompok yang sudah ada sebelum pengunjung memutuskan.

// Kertas Jejak. Baris barunya keluar di dasar seperti dari printer, dan mendorong yang lama ke atas.
export function TrailPaper({ play }: { play: Play }) {
  const groups = trailOf(play);
  const isGrowing = groups.length > ALREADY_PRINTED;
  return (
    <div className="kertas-sambung flex h-full flex-col-reverse overflow-hidden shadow-kertas @6xl:h-0 @6xl:min-h-full">
      <ol className="shrink-0 grow pt-3 pb-4">
        {groups.map(({ control, label, lines }, index) => (
          <li key={index} className={`grid ${index < ALREADY_PRINTED ? "" : "motion-safe:animate-dorong"}`}>
            <div className="-mx-2 min-h-0 overflow-hidden px-2">
              <ControlMark control={control} label={label} isFilled={control === "ask"} className="my-1.5" />
              <ol>
                {lines.map(({ title, detail }) => (
                  <PrintLine key={title} title={<Unbroken text={title} />} detail={detail} isCurrent={control === "ask" && !isGrowing} />
                ))}
              </ol>
            </div>
          </li>
        ))}
      </ol>
      {isGrowing && <span aria-hidden className="absolute inset-x-0 top-0 z-10 h-7 bg-linear-to-b from-tinta/30 to-transparent @max-6xl:hidden" />}
    </div>
  );
}

// Nomor pesanannya tidak terpotong di tanda hubungnya.
function Unbroken({ text }: { text: string }) {
  const [before = "", after] = text.split(ORDER_CODE);
  if (after === undefined) return text;
  return (
    <>
      {before}
      <span className="whitespace-nowrap">{ORDER_CODE}</span>
      {after}
    </>
  );
}
