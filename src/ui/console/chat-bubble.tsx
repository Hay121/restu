import { Bot, Cog, User, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/ui/avatar";
import { ChatPicture } from "@/ui/chat-picture";
import { LinkedText } from "@/ui/linked-text";
import { readBill } from "@/ui/stage/bill";
import { BillNote } from "@/ui/stage/bill-note";
import { LinkButton, readLinks } from "@/ui/stage/message-links";
import { keepUnits, Unbroken } from "@/ui/unbroken";
import type { Message } from "./chat-turns";

type Writer = { name: string; icon: LucideIcon; tone: string; bubble: string; clock: string };

const STORE: Record<Exclude<Message["sender"], "customer">, Writer> = {
  agent: { name: "Restu", icon: Bot, tone: "text-agen", bubble: "bg-agen-lembut", clock: "text-tinta-2" },
  owner: { name: "Kamu", icon: User, tone: "", bubble: "bg-tinta text-kertas [&_a]:text-kertas", clock: "text-tinta-pudar" },
  system: { name: "Pesan otomatis", icon: Cog, tone: "text-tinta-2", bubble: "bg-kertas", clock: "text-tinta-2" },
};
const BUBBLE = "w-fit max-w-full rounded-l px-4 py-2.5 shadow-kertas";

type Props = Message & { customerName: string; isFirst: boolean };

// Pelanggan di kiri dengan wajahnya, toko di kanan. Yang menulis untuk toko dibedakan: Restu, kamu, atau pesan otomatis.
export function ChatBubble({ customerName, isFirst, ...message }: Props) {
  if (message.sender !== "customer") return <StoreBubble {...message} isFirst={isFirst} />;
  return (
    <div className="flex max-w-[92%] items-start gap-2.5 sm:max-w-[80%]">
      <span className="w-8 shrink-0">{isFirst && <Avatar name={customerName} size="s" />}</span>
      <div className={`${BUBBLE} bg-kertas ${isFirst ? "rounded-tl-none" : ""}`}>
        <p className="sr-only">{customerName}</p>
        {message.picture && <ChatPicture url={message.picture} />}
        <Words time={message.time} clock="text-tinta-2">
          {keepUnits(message.text)}
        </Words>
      </div>
    </div>
  );
}

function StoreBubble({ sender, text, time, isFirst }: Message & { isFirst: boolean }) {
  const { name, icon: Icon, tone, bubble, clock } = STORE[sender as keyof typeof STORE];
  const isTyped = sender === "owner"; // Ketikan pemilik ditampilkan apa adanya.
  const bill = isTyped ? null : readBill(text);
  const { words, links } = isTyped ? { words: text, links: [] } : readLinks(bill ? bill.after : text);
  return (
    <div className="ml-auto flex max-w-[88%] justify-end sm:max-w-[78%]">
      <div className={`${BUBBLE} ${bubble} ${isFirst ? "rounded-tr-none" : ""}`}>
        <p className={isFirst ? `mb-0.5 flex items-center gap-1.5 text-sm font-bold ${tone}` : "sr-only"}>
          <Icon size={16} strokeWidth={2} className="shrink-0" aria-hidden /> {name}
        </p>
        {bill && (
          <>
            <p className="wrap-anywhere whitespace-pre-line">
              <Unbroken text={bill.before} />
            </p>
            <div className="-mx-1">
              <BillNote {...bill} />
            </div>
          </>
        )}
        <Words time={time} clock={clock}>
          <LinkedText text={words} />
        </Words>
        {links.map((link) => (
          <LinkButton key={link.address} {...link} />
        ))}
      </div>
    </div>
  );
}

// Jamnya di pojok, seperti di aplikasi chat. Ruang kosong selebar jamnya di ujung kalimat membuat keduanya tidak bertindihan.
const Words = ({ time, clock, children }: { time: string; clock: string; children: ReactNode }) => (
  <p className="relative wrap-anywhere whitespace-pre-line text-wrap">
    {children}
    <span aria-hidden className="inline-block w-11" /> <span className={`absolute right-0 -bottom-0.5 text-xs ${clock}`}>{time}</span>
  </p>
);
