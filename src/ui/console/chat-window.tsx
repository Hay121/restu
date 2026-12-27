import type { ChatView } from "@/agent/console/chats";
import { TypingDots } from "@/ui/typing-dots";
import { ChatBubble } from "./chat-bubble";
import { turnsOf } from "./chat-turns";
import { StepStrip } from "./step-strip";

type Props = {
  customerName: string;
  timeline: ChatView["timeline"];
  days?: Record<string, string>; // Hari tiap pesan menurut id-nya, untuk pembatas harinya.
  isWorking?: boolean;
  children: React.ReactNode; // Kakinya: kotak balasan, atau siapa yang membalas.
};

// Percakapan dari sisi toko: pelanggan di kiri, toko di kanan. Isinya menggulung sendiri, dan kakinya menempel di dasar layar
// bila obrolannya lebih tinggi dari sisa layarnya, kecuali hurufnya begitu besar sampai kakinya menutupi pesannya (@3xs). Di
// ponsel tingginya mengikuti isinya; di samping kolom lain setinggi layar.
export const ChatWindow = ({ customerName, timeline, days, isWorking = false, children }: Props) => (
  <section
    aria-label={`Percakapan dengan ${customerName}`}
    className="flex max-h-[max(25rem,calc(100dvh-11.5rem-var(--dasar-lekat)))] flex-col overflow-clip bg-meja-tua max-sm:-mx-4 sm:rounded-m @2xl:h-[max(25rem,calc(100dvh-10.25rem-var(--dasar-lekat)))] @2xl:max-h-none"
  >
    {/* Dibalik supaya selalu menempel ke pesan terbaru tanpa JavaScript. */}
    <div className="panel-gulung flex min-h-0 flex-auto flex-col-reverse" tabIndex={0} role="log" aria-label="Isi percakapan">
      <div className="px-4 pb-5 sm:px-5">
        {turnsOf(timeline, days).map(({ key, day, isFirst, message, steps }) => (
          <div key={key} className={isFirst ? "pt-5" : "pt-1.5"}>
            {day && <p className="mb-4 text-center text-sm font-bold">{day}</p>}
            {message && <ChatBubble {...message} customerName={customerName} isFirst={isFirst} />}
            {steps && <StepStrip {...steps} />}
          </div>
        ))}
        {isWorking && (
          <p className="mt-5 ml-auto w-fit rounded-l rounded-tr-none bg-agen-lembut px-4 py-2 shadow-kertas">
            <TypingDots className="bg-agen" />
            <span className="sr-only">Restu sedang menulis</span>
          </p>
        )}
      </div>
    </div>
    <div className="bottom-(--dasar-lekat) bg-kertas @3xs:sticky px-4 py-3 shadow-kertas sm:px-5">{children}</div>
  </section>
);
