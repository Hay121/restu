import Link from "next/link";
import { RANGES, sentenceOf } from "@/ui/mandate/zones";
import { Ruler, type Zone } from "@/ui/ruler";

const { max, step, short } = RANGES.apply_discount;

// Mistar wewenang selama mejanya kosong: sampai mana Restu boleh sendiri, dan mulai mana ia harus bertanya.
export const LimitNote = ({ zones }: { zones: Zone[] }) => (
  <div className="bg-kertas px-5 pt-4 pb-2 shadow-kertas @max-3xs:px-3">
    <h3 className="font-extrabold">Batas diskon yang boleh diputuskan Restu</h3>
    <Ruler zones={zones} max={max} step={step} scale={short} className="mt-3" />
    <p className="mt-3 text-sm">{sentenceOf("apply_discount", zones)}</p>
    <Link href="/batas-kuasa" className="inline-flex min-h-11 items-center text-sm font-bold underline decoration-[1.5px] underline-offset-4">
      Ubah batasnya
    </Link>
  </div>
);
