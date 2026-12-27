import { Hourglass } from "lucide-react";
import { TearStrip } from "@/ui/paper/slip";
import { LimitSlider } from "./limit-slider";

type Props = { minutes: number; isToldAutomatically: boolean; onChange: (minutes: number) => void };

// Berapa lama sebuah Kartu Restu menunggu. Lembarnya memakai sobekan kuning yang sama dengan kartunya.
export function DecisionTime({ minutes, isToldAutomatically, onChange }: Props) {
  return (
    <section aria-labelledby="waktu">
      <h2 id="waktu" className="text-xl font-extrabold">
        Waktu untuk memutuskan
      </h2>
      <div className="mt-3 bayang-kertas">
        {/* Hanya contoh. Bila dibacakan, terdengar seperti ada kartu yang sedang menunggu. */}
        <div aria-hidden>
          <TearStrip className="bg-tunggu-isi @3xl:px-7">
            <span className="flex items-center gap-2 font-bold">
              <Hourglass size={18} strokeWidth={2} /> Menunggu restumu
            </span>{" "}
            <span className="tabular-nums">{minutes} menit lagi</span>
          </TearStrip>
        </div>
        <div className="bg-kertas px-5 pt-2 pb-5 @3xl:px-7">
          <LimitSlider label="Kartu Restu berlaku" value={minutes} min={1} max={60} step={1} text={`${minutes} menit`} onChange={onChange}>
            <span className="absolute inset-y-3.5 inset-x-0 rounded-m bg-tunggu-isi" />
            <span className="absolute inset-y-1.5 right-0 w-(--lebar-jari) rounded-[7px] bg-tinta shadow-kertas before:absolute before:inset-y-2.5 before:left-1/2 before:w-2.5 before:-translate-x-1/2 before:border-x-2 before:border-kertas/60" />
          </LimitSlider>
          <p className="mt-1">Lewat dari itu, aksinya batal dengan aman{isToldAutomatically ? " dan pelanggan dikabari" : ""}.</p>
        </div>
      </div>
    </section>
  );
}
