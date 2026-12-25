import type { ChatView } from "@/agent/console/chats";
import { ChatPicture } from "@/ui/chat-picture";
import { LinkedText } from "@/ui/linked-text";
import { lookOf } from "@/ui/trace/look";
import { ConsoleLink } from "./link";

type Entry = ChatView["timeline"][number];
type Message = Extract<Entry, { kind: "message" }>;
type Steps = Extract<Entry, { kind: "steps" }>;

const LOOK: Record<Message["sender"], { name: string; bubble: string }> = {
  customer: { name: "", bubble: "border border-garis bg-permukaan" },
  agent: { name: "Restu", bubble: "ml-auto bg-agen-lembut" },
  owner: { name: "Kamu", bubble: "ml-auto bg-manual-lembut" },
  system: { name: "Pesan otomatis", bubble: "ml-auto border border-garis bg-permukaan" },
};

type Props = { customerName: string; timeline: Entry[]; children: React.ReactNode };

// Percakapan dari sisi toko: pelanggan di kiri, toko di kanan. Tingginya paling banyak selayar dan isinya menggulung
// sendiri, jadi kotak balasan di kakinya selalu terlihat.
export const ChatWindow = ({ customerName, timeline, children }: Props) => (
  <section aria-label={`Percakapan dengan ${customerName}`} className="mt-3 flex max-h-[max(26rem,calc(100dvh-16.5rem))] flex-col overflow-hidden rounded-m border border-garis bg-permukaan lg:h-[calc(100dvh-12.5rem)] lg:min-h-[26rem]">
    {/* Dibalik supaya selalu menempel ke pesan terbaru tanpa JavaScript. */}
    <div className="panel-gulung flex min-h-0 flex-auto flex-col-reverse bg-kertas" tabIndex={0} role="log" aria-label="Isi percakapan">
      <div className="mb-auto grid grid-cols-1 gap-3 px-3 py-4 sm:px-4">
        {timeline.map((entry) => (entry.kind === "message" ? <Bubble key={entry.id} {...entry} customerName={customerName} /> : <StepChips key={`${entry.runId}-${entry.steps[0]?.id}`} {...entry} />))}
      </div>
    </div>
    <div className="border-t border-garis px-3 py-3 sm:px-4">{children}</div>
  </section>
);

function Bubble({ sender, text, picture, time, customerName }: Message & { customerName: string }) {
  const { name, bubble } = LOOK[sender];
  return (
    <div className={`w-fit max-w-[88%] rounded-m px-3 py-2 sm:max-w-[75%] ${bubble}`}>
      <p className={name ? "text-xs font-semibold" : "sr-only"}>{name || customerName}</p>
      {picture && <ChatPicture url={picture} />}
      <p className="wrap-anywhere whitespace-pre-line text-wrap">{sender === "customer" ? text : <LinkedText text={text} />}</p>
      <p className="mt-1 text-right text-xs text-tinta-2">{time}</p>
    </div>
  );
}

// Langkah agen di antara dua pesan. Yang otomatis cukup ikonnya; yang lain menyebut siapa yang memutuskan.
const StepChips = ({ runId, steps }: Steps) => (
  <ConsoleLink href={`/jejak/${runId}`} className="ml-auto flex min-h-11 max-w-[88%] flex-wrap items-center justify-end gap-1.5 rounded-s sm:max-w-[75%]">
    {steps.map(({ id, label, ...step }) => {
      const look = lookOf(step);
      if (!look) return null;
      const { icon: Icon, badge, label: control } = look;
      return (
        <span key={id} className={`inline-flex items-center gap-1 rounded-s px-2 py-0.5 text-xs font-semibold ${badge}`}>
          <Icon size={16} strokeWidth={1.75} className="shrink-0" aria-hidden />
          {step.decision?.kind === "ALLOW" && !step.approval ? (
            <>
              {label} <span className="sr-only">otomatis</span>
            </>
          ) : (
            `${label}: ${control.charAt(0).toLowerCase()}${control.slice(1)}`
          )}
        </span>
      );
    })}
  </ConsoleLink>
);
