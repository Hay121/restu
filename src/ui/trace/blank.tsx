import { CONTROL, ControlMark, type Control } from "@/ui/control";

const LEGEND: [Control, string, string][] = [
  ["auto", "Otomatis", "Restu mengerjakannya sendiri, karena masih di dalam batasmu."],
  ["ask", "Perlu restu", "Restu berhenti dan menunggu keputusanmu."],
  ["deny", "Dilarang aturan", "Aturan toko menahannya, siapa pun yang meminta."],
];

// Sebelum ada yang dikerjakan, kertasnya dipakai untuk menjelaskan cara membacanya.
export const BlankTrace = () => (
  <div>
    <h3 className="text-lg font-extrabold">Belum ada yang dikerjakan</h3>
    <p className="mt-1 text-sm">Begitu ada pesan masuk, tiap langkah Restu tercetak di sini, lengkap dengan alasannya.</p>
    <ul className="mt-5 grid gap-3">
      {LEGEND.map(([control, label, text]) => (
        <li key={control} className={`-mx-2 border-l-[5px] py-1 pr-2 pl-3 text-sm ${CONTROL[control].rail}`}>
          <ControlMark control={control} label={label} isFilled={control === "ask"} />
          <p className="mt-1">{text}</p>
        </li>
      ))}
    </ul>
  </div>
);

export const LoadingTrace = () => (
  <div>
    <p className="font-semibold">Membuka Jejak…</p>
    <div aria-hidden className="mt-4 grid gap-2.5 motion-safe:animate-pulse">
      {["w-3/4", "w-full", "w-2/3", "w-5/6"].map((width) => (
        <span key={width} className={`h-5 rounded-s bg-arsip-tua ${width}`} />
      ))}
    </div>
  </div>
);
