import { Link2, SendHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { StoreEmblem } from "@/ui/art/scenes";
import { TypingDots } from "@/ui/typing-dots";
import { keepUnits } from "@/ui/unbroken";
import { CUSTOMER_SAYS, OWNER, replyTo, type Play } from "./story";

// Ponsel Dimas: permintaannya, lalu balasan yang mengikuti keputusan pengunjung.
export function CustomerPhone({ play }: { play: Play }) {
  const { step } = play;
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[2.25rem] border-[9px] border-tinta bg-air shadow-angkat">
      <div className="z-10 flex items-center gap-2.5 border-b-[1.5px] border-garis bg-kertas px-3.5 py-2.5">
        <StoreEmblem className="size-9 shrink-0" />
        <p className="text-sm leading-tight font-bold">
          Kopi Tepi Hujan <span className="block text-xs font-medium text-tinta-2">Dilayani Restu, asisten AI</span>
        </p>
      </div>
      {/* Dibalik: selama muat, pesannya mulai dari atas. Begitu penuh, yang baru mendorong yang lama ke balik kepalanya. */}
      <div role="log" aria-label="Percakapan Dimas" className="flex grow flex-col-reverse overflow-hidden px-2.5 text-sm @max-6xl:min-h-72 @6xl:h-0">
        <div className="flex shrink-0 grow flex-col gap-2.5 pt-3 pb-2">
          <Message sender="Pelanggan" isCustomer time="16.40">
            {keepUnits(CUSTOMER_SAYS)}
          </Message>
          <Message sender="Pesan otomatis" time="16.40">
            Sebentar ya, Kak. Aku konfirmasi dulu ke pemilik toko.
          </Message>
          {step === "replying" && (
            <p className="w-fit rounded-m rounded-bl-none bg-kertas px-3 py-1 motion-safe:animate-pesan">
              <TypingDots />
              <span className="sr-only">Restu sedang mengetik</span>
            </p>
          )}
          {step === "done" && (
            <div className="grid min-h-9 motion-safe:animate-dorong motion-safe:[animation-duration:320ms] motion-safe:[animation-timing-function:ease-out]">
              <div className="min-h-0 overflow-hidden">
                <Reply play={play} />
              </div>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden className="flex items-center gap-2 border-t-[1.5px] border-garis bg-kertas py-2 pr-2 pl-3 text-sm text-tinta-2">
        <span className="grow rounded-full bg-air px-3.5 py-2">Tulis pesan</span>
        <span className="grid size-9 place-items-center rounded-full bg-tinta text-kertas">
          <SendHorizontal size={17} strokeWidth={2} />
        </span>
      </div>
    </div>
  );
}

type MessageProps = { sender: string; isCustomer?: boolean; time: string; children: ReactNode };

const Message = ({ sender, isCustomer = false, time, children }: MessageProps) => (
  <div className={`w-fit max-w-[94%] rounded-m px-3 py-2 ${isCustomer ? "ml-auto rounded-br-none bg-tinta text-kertas" : "rounded-bl-none bg-kertas"}`}>
    <p className={isCustomer ? "sr-only" : "text-xs font-bold"}>{sender}</p>
    {children}
    <p className={`mt-0.5 text-right text-xs ${isCustomer ? "text-tinta-pudar" : "text-tinta-2"}`}>{time}</p>
  </div>
);

function Reply({ play }: { play: Play }) {
  const { opening, lines, total, closing } = replyTo(play);
  return (
    <div className="origin-bottom-left motion-safe:animate-pesan">
      <Message sender="Restu, asisten AI" time={OWNER.time}>
        <p>{opening}</p>
        <dl className="tepi-nota my-2 bg-salinan px-2.5 pt-2 pb-3.5 leading-snug">
          {lines.map(({ label, amount }) => (
            <div key={label} className="flex justify-between gap-2 py-0.5">
              <dt>{label}</dt>
              <dd className="tabular-nums">{amount}</dd>
            </div>
          ))}
          <div className="mt-1 flex items-baseline justify-between gap-2 border-t-[1.5px] border-tinta/25 pt-1.5 font-extrabold">
            <dt>Total</dt>
            <dd className="text-lg tracking-tight">{total}</dd>
          </div>
        </dl>
        {closing ?? (
          <p className="flex items-center gap-1.5 font-bold">
            <Link2 size={17} strokeWidth={2.2} aria-hidden /> <span className="sr-only">Tautan bayar:</span> Bayar {total}
          </p>
        )}
      </Message>
    </div>
  );
}
