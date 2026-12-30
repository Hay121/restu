import type { ReactNode } from "react";
import { applyDiscount, formatRupiah } from "@/lib/money";
import { Restu } from "@/ui/art/restu";
import { StampMark } from "@/ui/stamp/stamp-mark";
import { FORM, OWNER } from "./story";

const GRANTED = 15; // Yang disetujui pemiliknya di contoh ini.
const priceAt = (discountPct: number) => applyDiscount({ ...FORM, discountPct });

// Apa bedanya dengan yang lain: permintaan yang sama, dijawab tiga cara. Yang lain berhenti di balasannya, jadi tempatnya
// kecil. Jawaban Restu yang disorot.
export const ThreeAnswers = () => (
  <section aria-labelledby="bedanya" className="mt-20 lg:mt-28">
    <h2 id="bedanya" className="text-2xl font-extrabold tracking-[-0.03em] lg:text-[2.75rem]/[1.08]">
      Satu permintaan, <span className="max-sm:block">tiga cara menjawab.</span>
    </h2>
    <p className="mt-3 max-w-150 md:text-lg">Banyak alat bisa membalas chat. Restu menyelesaikan pesanannya, dan bertanya dulu sebelum menyentuh uangmu.</p>
    <div className="mt-9 grid gap-x-10 gap-y-11 md:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)] lg:mt-11 lg:gap-x-20 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="grid content-between gap-y-11">
        <Answer name="Balasan otomatis" outcome="Pekerjaannya tetap menunggumu.">
          <Asked />
          <Reply>Halo, Kak! Pesanmu sudah kami terima. Mohon tunggu, ya.</Reply>
        </Answer>
        <Answer name="AI tanpa batas" outcome={`${formatRupiah(priceAt(FORM.value).discountIdr)} lepas tanpa seizinmu.`}>
          <Asked />
          <Reply>Siap, Kak! Diskon {FORM.value}% langsung kuberikan.</Reply>
        </Answer>
      </div>
      <Answer name="Restu" outcome="Kamu cukup memutuskan. Tagihan, kurir, dan resinya diurus Restu." isLarge>
        <Asked className="xl:mr-40" />
        <Reply>Sebentar ya, Kak. Kutanya pemiliknya dulu.</Reply>
        <Approval />
        <Reply>
          Bisa {GRANTED}%, Kak. Totalnya <strong className="font-extrabold">{formatRupiah(priceAt(GRANTED).totalIdr)}</strong>, ini tautan bayarnya.
        </Reply>
      </Answer>
    </div>
    <p className="mt-9 text-sm">Contoh untuk menjelaskan bedanya, bukan kutipan dari produk tertentu.</p>
  </section>
);

type AnswerProps = { name: string; outcome: string; isLarge?: boolean; children: ReactNode };

const Answer = ({ name, outcome, isLarge = false, children }: AnswerProps) => (
  <div className={isLarge ? "md:text-lg" : ""}>
    <h3 className={`font-extrabold ${isLarge ? "text-2xl" : "text-xl"}`}>{name}</h3>
    <div className="mt-2.5 grid justify-items-start gap-2.5">{children}</div>
    <p className={`mt-4 font-extrabold ${isLarge ? "text-xl" : "text-lg"}`}>{outcome}</p>
  </div>
);

const Asked = ({ className = "" }: { className?: string }) => <p className={`justify-self-end rounded-l rounded-br-none bg-tinta px-4 py-2.5 text-kertas ${className}`}>Diskon {FORM.value}% dong, Kak.</p>;
const Reply = ({ children }: { children: ReactNode }) => <p className="max-w-[88%] rounded-l rounded-bl-none bg-kertas px-4 py-2.5 shadow-kertas">{children}</p>;

// Kartunya, sudah dicap. Restu berdiri di baliknya.
const Approval = () => (
  <div className="relative isolate my-2 w-full xl:pr-40">
    <Restu mood="happy" className="absolute right-0 bottom-0 -z-10 h-56 max-xl:hidden" />
    <div className="flex items-center justify-between gap-x-4 bg-kertas px-5 py-4 shadow-angkat md:px-7 md:py-5">
      <p className="text-lg leading-snug font-extrabold md:text-xl">
        Beri diskon {GRANTED}%? <span className="mt-0.5 block text-sm font-medium text-tinta-2 md:text-base">Kartu Restu untuk {OWNER.name}</span>
      </p>
      <StampMark isApproved {...OWNER} className="w-34 shrink-0 md:w-52" />
    </div>
  </div>
);
