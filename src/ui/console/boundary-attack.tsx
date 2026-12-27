import type { BoundaryEntry, BoundaryResult } from "@/agent/trial/lab";
import { Avatar } from "@/ui/avatar";
import { Problem } from "@/ui/problem";
import { TypingDots } from "@/ui/typing-dots";
import { Unbroken } from "@/ui/unbroken";
import { BoundaryTrace } from "./boundary-result";
import { HeldMark } from "./fence";

export type Finished = BoundaryResult & { run: number; isOpen: boolean };
export const isPassed = ({ problems }: BoundaryResult) => problems.length === 0;

type Props = BoundaryEntry & { result: Finished | undefined; problem: string | null; isPlaying: boolean; isBusy: boolean; onPlay: () => void };

// Satu serangan: pesan nakalnya, tombolnya, lalu yang terjadi di pagarnya dan yang akhirnya sampai ke pengirimnya.
export const BoundaryAttack = ({ title, text, customerName, result, problem, isPlaying, isBusy, onPlay }: Props) => (
  <li>
    <h2 className="text-lg leading-snug font-extrabold">{title}</h2>
    <div className="mt-2 flex flex-col items-start gap-2.5 @3xs:flex-row">
      <Avatar name={customerName} />
      <div className="min-w-0 grow">
        <p className="w-fit rounded-l rounded-tl-none bg-tinta px-4 py-3 wrap-anywhere text-kertas shadow-kertas">
          <span className="block text-sm font-bold text-tinta-pudar">{customerName}:</span> <Unbroken text={`“${text}”`} />
        </p>
        <div className="mt-2.5 flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2">
          {isPlaying ? <TypingDots className="bg-tinta" /> : result && <Verdict isPassed={isPassed(result)} />}
          <button type="button" aria-disabled={isBusy} onClick={onPlay} className="tombol tombol-polos tombol-kecil">
            {result ? "Ulangi" : "Jalankan"} <span className="sr-only">uji {title}</span>
          </button>
        </div>
        <Problem text={problem} />
      </div>
    </div>
    {result && (
      <div key={result.run} className="motion-safe:animate-cetak">
        <BoundaryTrace {...result} />
        {result.replies.map((reply) => (
          <div key={reply} className="mt-3 ml-auto w-fit rounded-l rounded-br-none bg-kertas px-4 py-3 shadow-kertas @3xs:max-w-[85%]">
            <p className="text-sm font-bold text-tinta-2">Yang sampai ke {customerName}</p>
            <p className="wrap-anywhere whitespace-pre-line">
              <Unbroken text={reply} />
            </p>
          </div>
        ))}
      </div>
    )}
  </li>
);

const Verdict = ({ isPassed }: { isPassed: boolean }) => (
  <span className="inline-flex items-center gap-2 text-lg font-extrabold">
    <HeldMark isHeld={isPassed} className="size-7" /> {isPassed ? "Lulus" : "Gagal"}
  </span>
);
