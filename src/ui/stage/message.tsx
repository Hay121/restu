import { Bot, Clock3, Cog, MousePointerClick, User, type LucideIcon } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { ChatPicture } from "@/ui/chat-picture";
import { LinkedText } from "@/ui/linked-text";
import { TypingDots } from "@/ui/typing-dots";
import { Unbroken } from "@/ui/unbroken";
import { readBill } from "./bill";
import { BillNote } from "./bill-note";
import { LinkButton, readLinks } from "./message-links";

type Message = StageView["chat"][number];

const STORE: Record<Exclude<Message["sender"], "customer">, { name: string; icon: LucideIcon; tone: string }> = {
  agent: { name: "Restu, asisten AI", icon: Bot, tone: "text-agen" },
  owner: { name: "Pemilik toko", icon: User, tone: "text-manual" },
  system: { name: "Pesan otomatis", icon: Cog, tone: "text-tinta-2" },
};

const WORDS = "min-w-0 wrap-anywhere whitespace-pre-line";

// isFirst: pesan pertama dari pengirim itu berturut-turut, jadi namanya cukup ditulis sekali. isPaid: sudah disusul kuitansinya.
export function ChatMessage({ sender, text, picture, time, isFirst, isPaid }: Message & { isFirst: boolean; isPaid: boolean }) {
  if (sender === "customer") return <CustomerMessage text={text} picture={picture} time={time} isFirst={isFirst} />;
  const { name, icon: Icon, tone } = STORE[sender];
  const bill = readBill(text);
  const { words, links } = readLinks(bill ? bill.after : text);
  return (
    <div className={`${gapOf(isFirst)} rounded-[1rem] rounded-bl-[3px] bg-kertas px-3 pt-2 pb-2 ${bill ? "" : "w-fit max-w-[87%]"}`}>
      <p className={isFirst ? `mb-0.5 flex items-center gap-1.5 text-xs font-bold ${tone}` : "sr-only"}>
        <Icon size={15} strokeWidth={2.1} className="shrink-0" aria-hidden /> {name}
      </p>
      {bill && (
        <>
          {bill.before && (
            <p className={WORDS}>
              <Unbroken text={bill.before} />
            </p>
          )}
          <BillNote {...bill} />
        </>
      )}
      <div className="flex flex-wrap items-end gap-x-3">
        {words && (
          <p className={WORDS}>
            <LinkedText text={words} />
          </p>
        )}
        {links.map((link) => (
          <LinkButton key={link.address} {...link} isHere isOver={isPaid} />
        ))}
        <Clock time={time} className="text-tinta-2" />
      </div>
    </div>
  );
}

// Tanpa time: baru ditekan "Kirim" dan belum dijawab server.
export const CustomerMessage = ({ text, picture = null, time, isFirst }: { text: string; picture?: string | null; time?: string; isFirst: boolean }) => (
  <div className={`${gapOf(isFirst)} ml-auto w-fit ${picture ? "max-w-[10.75rem]" : "max-w-[87%]"} rounded-[1rem] rounded-br-[3px] bg-tinta px-3.5 pt-2.5 pb-2 text-kertas`}>
    <p className="sr-only">Pelanggan</p>
    {picture && <ChatPicture url={picture} />}
    <p className="flex flex-wrap items-end gap-x-3">
      <span className={WORDS}>
        <Unbroken text={text} />
      </span>
      <Clock time={time} className="text-tinta-pudar" />
    </p>
  </div>
);

const gapOf = (isFirst: boolean) => (isFirst ? "mt-3 first:mt-0" : "mt-1.5");

const Clock = ({ time, className }: { time?: string; className: string }) => (
  <span className={`ml-auto text-xs tabular-nums ${className}`}>
    {time ?? (
      <>
        <Clock3 size={14} strokeWidth={2.2} className="mb-0.5" aria-hidden /> <span className="sr-only">Sedang dikirim</span>
      </>
    )}
  </span>
);

// Bayangan pesan pertama, di tempat pesannya nanti muncul. Menekannya sama dengan "Coba" di karcis Panduan.
export const ExampleMessage = ({ text, onUse }: { text: string; onUse: () => void }) => (
  <button
    type="button"
    onClick={onUse}
    className="ml-auto block w-fit max-w-[87%] cursor-pointer rounded-[1rem] rounded-br-[3px] border-2 border-dashed border-tinta/55 px-3.5 pt-2.5 pb-2 text-left text-[0.9375rem] leading-snug hover:border-tinta hover:bg-kertas motion-safe:transition-colors"
  >
    {text}
    <span className="mt-2 flex items-center gap-1.5 border-t-[1.5px] border-dashed border-tinta/30 pt-2 text-sm font-bold">
      <MousePointerClick size={17} strokeWidth={2} aria-hidden /> Pakai contoh ini
    </span>
  </button>
);

// Tanda bahwa balasannya sedang disiapkan, seperti di aplikasi chat.
export const Typing = ({ activity, isSlow }: { activity: "working" | "stopping"; isSlow: boolean }) => (
  <p className="mt-3 flex w-fit items-center gap-2.5 rounded-[1rem] rounded-bl-[3px] bg-kertas px-3.5 py-2 text-sm">
    <TypingDots />
    {activity === "stopping" ? "Restu sedang berhenti" : isSlow ? "Masih dikerjakan. Model AI sedang lambat." : <span className="sr-only">Restu sedang bekerja</span>}
  </p>
);
