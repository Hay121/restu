import { Hourglass, MessageCircleQuestionMark } from "lucide-react";
import { Avatar } from "@/ui/avatar";
import { TearStrip } from "@/ui/paper/slip";
import { Problem } from "@/ui/problem";
import type { CardApproval } from "./card-frame";

export type Badge = "Perlu restu" | "Perlu jawaban";

// minutesGiven: rekaman Mode Tur dibuat sebelum ada isian ini.
type StripProps = Pick<CardApproval, "minutesLeft"> & { minutesGiven?: number; badge: Badge; isShort?: boolean };

// Sobekan kuning di atas kartunya: apa yang ditunggu, dan sampai kapan. Sisa waktunya juga terlihat sebagai garis yang
// memendek. isShort: kartunya sempit, jadi akibatnya disebut di bawah tombolnya.
export function CardStrip({ badge, minutesLeft, minutesGiven, isShort = false }: StripProps) {
  const Icon = badge === "Perlu restu" ? Hourglass : MessageCircleQuestionMark;
  const share = minutesGiven ? Math.min(1, minutesLeft / minutesGiven) : null;
  return (
    <TearStrip className="bg-tunggu-isi text-tinta">
      <span className="inline-flex items-center gap-2 text-base font-extrabold">
        <Icon size={19} strokeWidth={2.1} aria-hidden /> {badge}
      </span>
      {/* Sesudah waktunya habis, kartunya masih ada sebentar sampai aksinya dibatalkan server. */}
      <span className="tabular-nums">{minutesLeft > 0 ? `${minutesLeft} menit${isShort ? " lagi" : ", lalu batal otomatis"}` : "waktunya habis"}</span>
      {share !== null && (
        <span aria-hidden className="block h-1 basis-full overflow-hidden rounded-full bg-tinta/20">
          <span style={{ width: `${share * 100}%` }} className="block h-full rounded-full bg-tinta motion-safe:transition-[width] motion-safe:duration-700" />
        </span>
      )}
    </TearStrip>
  );
}

// Yang ditulis orangnya sendiri, dengan wajahnya. Di kartu dari misi, isinya perintah pemilik.
export const Quote = ({ customerName, card: { quote } }: Pick<CardApproval, "customerName" | "card">) =>
  quote && (
    <div className="mt-3 flex items-start gap-2.5">
      {customerName && <Avatar name={customerName} size="s" />}
      <p className="min-w-0 rounded-m rounded-tl-none bg-air px-3 py-2 text-sm">
        <span className="line-clamp-4 wrap-anywhere">
          <strong className="font-bold">{customerName ?? "Perintahmu"}:</strong> “{quote}”
        </span>
      </p>
    </div>
  );

export const Reason = ({ title, text }: { title: string; text: string | null }) =>
  text && (
    <p className="mt-2 text-sm">
      <strong className="font-bold">{title}:</strong> {text}
    </p>
  );

// Yang masuk sesudah kartunya dibuat, dan sebab keputusannya tertahan. Tepat di atas tombolnya.
export const BeforeDeciding = ({ customerName, newMessages, problem }: Pick<CardApproval, "customerName" | "newMessages"> & { problem: string | null }) => (
  <>
    <div role="status">
      {newMessages.length > 0 && (
        <div className="mb-3 rounded-s bg-tunggu-lembut px-3 py-2 text-sm">
          <p className="font-bold">{customerName ?? "Pelanggan"} menulis lagi:</p>
          {newMessages.map((text, index) => (
            <p key={index} className="wrap-anywhere">
              “{text}”
            </p>
          ))}
        </div>
      )}
    </div>
    <Problem text={problem} />
  </>
);

// Di deretan ponsel semua kartunya sama tinggi. Sisanya baris nota yang masih kosong.
export const BlankLines = () => <div aria-hidden className="order-last grow bg-[repeating-linear-gradient(transparent_0_calc(2.25rem-1.5px),var(--color-garis)_0_2.25rem)]" />;
