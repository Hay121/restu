import type { ConsoleCard } from "@/agent/console/decisions";
import type { ChatRow } from "@/agent/console/chats";
import { formatMoment } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { openTaskNote } from "@/ui/stage/sentences";
import { Unbroken } from "@/ui/unbroken";
import { chatLook } from "./chat-state";
import { ConsoleLink } from "./link";

type Asking = Pick<ConsoleCard, "isQuestion" | "minutesLeft">;
type Props = { chat: ChatRow; card: Asking | undefined; isFirst: boolean; isPaused: boolean; now: Date };

// Satu pelanggan yang menunggu pemilik: orangnya di depan meja, ucapannya di balonnya, lalu apa yang ditunggu darimu.
// Seluruhnya bisa disentuh, dan tautannya memakai kata kerja di tombolnya.
export function WaitingChat({ chat, card, isFirst, isPaused, now }: Props) {
  const { id, customerName, isTakenOver, isOnHold, unanswered, openTask, latest } = chat;
  const { label, icon: Icon, fill } = chatLook({ ...chat, isPaused, isQuestion: card?.isQuestion });
  const detail = card ? (card.minutesLeft > 0 ? `sisa ${card.minutesLeft} menit` : "waktunya habis") : openTask && openTaskNote(openTask, isTakenOver, isOnHold);
  return (
    <li className="group relative flex items-start gap-3">
      <span className="relative *:first:size-13">
        <Avatar name={customerName} size="l" />
        {Icon && (
          <span aria-hidden className={`absolute -right-1.5 -bottom-1.5 grid size-6.5 place-items-center rounded-full ring-2 ring-meja ${fill}`}>
            <Icon size={15} strokeWidth={2.4} />
          </span>
        )}
      </span>
      <div className="min-w-0 grow">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="min-w-0 text-lg leading-snug font-extrabold wrap-anywhere">{customerName}</span>
          <span className="flex shrink-0 items-center gap-2 text-sm font-semibold">
            {formatMoment(latest.at, now)}
            {unanswered.length > 1 && <Count of={unanswered.length} />}
          </span>
        </p>
        <p className="mt-1 w-fit max-w-full rounded-l rounded-tl-none bg-kertas px-4 py-2.5 shadow-kertas motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:-translate-y-0.5">
          <span className="line-clamp-3 wrap-anywhere">
            <Unbroken text={unanswered.at(-1) ?? `${WRITER[latest.sender]}${latest.text}`} />
          </span>
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <p className="min-w-0 text-sm">
            <span className="font-bold">{label}</span> {detail && <span className="block">{detail}</span>}
          </p>
          <ConsoleLink href={`/percakapan/${id}`} className="ml-auto outline-none after:absolute after:-inset-2 after:rounded-m focus-visible:after:outline-3">
            <span className={`tombol tombol-kecil group-active:translate-y-1 ${isFirst ? "" : "tombol-polos"}`}>
              {verbOf(chat, card)}
              <span className="sr-only"> {customerName}</span>
            </span>
          </ConsoleLink>
        </div>
      </div>
    </li>
  );
}

export const WRITER: Record<ChatRow["latest"]["sender"], string> = { customer: "", agent: "Restu: ", owner: "Kamu: ", system: "Pesan otomatis: " };

const Count = ({ of }: { of: number }) => (
  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-tinta px-1.5 text-xs font-extrabold text-kertas">
    {of}
    <span className="sr-only"> pesan belum dijawab</span>
  </span>
);

function verbOf({ activity, isTakenOver, isOnHold, unanswered }: ChatRow, card: Asking | undefined): string {
  if (activity === "waiting") return card?.isQuestion ? "Jawab" : "Putuskan";
  if (isTakenOver) return unanswered.length > 0 ? "Balas" : "Buka";
  return isOnHold ? "Buka" : "Periksa";
}
