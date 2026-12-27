import { Bot, Cog, User, type LucideIcon } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { ChatPicture } from "@/ui/chat-picture";
import { LinkedText } from "@/ui/linked-text";
import { TypingDots } from "@/ui/typing-dots";
import { readBill } from "./bill";
import { BillNote } from "./bill-note";

type Message = StageView["chat"][number];

const STORE: Record<Exclude<Message["sender"], "customer">, { name: string; icon: LucideIcon; tone: string }> = {
  agent: { name: "Restu, asisten AI", icon: Bot, tone: "text-agen" },
  owner: { name: "Pemilik toko", icon: User, tone: "text-manual" },
  system: { name: "Pesan otomatis", icon: Cog, tone: "text-tinta-2" },
};

// isFirst: pesan pertama dari pengirim itu berturut-turut, jadi namanya cukup ditulis sekali.
export function ChatMessage({ sender, text, picture, time, isFirst }: Message & { isFirst: boolean }) {
  const gap = isFirst ? "mt-3 first:mt-0" : "mt-1.5";
  if (sender === "customer") {
    return (
      <div className={`${gap} ml-auto w-fit ${picture ? "max-w-[10.75rem]" : "max-w-[87%]"} rounded-[1rem] rounded-br-[3px] bg-tinta px-3.5 pt-2.5 pb-2 text-kertas`}>
        <p className="sr-only">Pelanggan</p>
        {picture && <ChatPicture url={picture} />}
        <p className="flex flex-wrap items-end gap-x-3">
          <span className="min-w-0 wrap-anywhere whitespace-pre-line">{text}</span>
          <Clock time={time} className="text-tinta-pudar" />
        </p>
      </div>
    );
  }
  const { name, icon: Icon, tone } = STORE[sender];
  const bill = readBill(text);
  return (
    <div className={`${gap} rounded-[1rem] rounded-bl-[3px] bg-kertas px-3 pt-2 pb-2 ${bill ? "" : "w-fit max-w-[87%]"}`}>
      <p className={isFirst ? `mb-0.5 flex items-center gap-1.5 text-xs font-bold ${tone}` : "sr-only"}>
        <Icon size={15} strokeWidth={2.1} className="shrink-0" aria-hidden /> {name}
      </p>
      {bill && (
        <>
          <Words text={bill.before} />
          <BillNote {...bill} />
        </>
      )}
      <div className="flex flex-wrap items-end gap-x-3">
        <Words text={bill ? bill.after : text} />
        <Clock time={time} className="text-tinta-2" />
      </div>
    </div>
  );
}

const Clock = ({ time, className }: { time: string; className: string }) => <span className={`ml-auto text-xs tabular-nums ${className}`}>{time}</span>;

// Tautan yang ditempelkan server di akhir pesan (src/domain/payments/bill.ts dan files/receipt-link.ts) menjadi tombol. Di
// rekaman Mode Tur alamatnya diganti "(tautan bayar)", jadi tombolnya tergambar tetapi tidak menuju ke mana pun.
const ACTION = /\s*(Bayar di sini|Kuitansi): (https?:\/\/\S+|\(tautan \w+\))\s*/;

function Words({ text }: { text: string }) {
  const parts = text.split(ACTION); // Teks, nama tautannya, alamatnya, lalu teks lagi.
  return parts.map((part, index) => {
    if (index % 3 === 2) return <ActionLink key={index} label={parts[index - 1] === "Kuitansi" ? "Buka kuitansi" : "Bayar di sini"} address={part} />;
    if (index % 3 === 1 || !part) return null;
    return (
      <p key={index} className="min-w-0 wrap-anywhere whitespace-pre-line">
        <LinkedText text={part} />
      </p>
    );
  });
}

function ActionLink({ label, address }: { label: string; address: string }) {
  const look = "tombol tombol-kecil mt-2.5 w-full";
  if (!address.startsWith("http")) return <span className={look}>{label}</span>;
  return (
    <a href={address} target="_blank" rel="noreferrer" className={look}>
      {label} <span className="sr-only">{address}</span>
    </a>
  );
}

// Tanda bahwa balasannya sedang disiapkan, seperti di aplikasi chat.
export const Typing = ({ activity, isSlow }: { activity: "working" | "stopping"; isSlow: boolean }) => (
  <p className="mt-3 flex w-fit items-center gap-2.5 rounded-[1rem] rounded-bl-[3px] bg-kertas px-3.5 py-2 text-sm">
    <TypingDots />
    {activity === "stopping" ? "Restu sedang berhenti" : isSlow ? "Masih dikerjakan. Model AI sedang lambat." : <span className="sr-only">Restu sedang bekerja</span>}
  </p>
);
