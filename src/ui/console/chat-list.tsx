import type { ChatRow } from "@/agent/console/chats";
import { formatMoment } from "@/lib/time";
import { ChatState } from "./chat-state";
import { ConsoleLink } from "./link";

const WRITER: Record<ChatRow["latest"]["sender"], string> = { customer: "", agent: "Restu: ", owner: "Kamu: ", system: "Pesan otomatis: " };

type Props = { chats: ChatRow[]; isPaused: boolean; now: Date };

export const ChatList = ({ chats, isPaused, now }: Props) => (
  <ul className="mt-4 divide-y divide-garis rounded-m border border-garis bg-permukaan">
    {chats.map(({ id, customerName, needsYou, latest, ...chat }) => (
      <li key={id}>
        <ConsoleLink href={`/percakapan/${id}`} className="group block px-4 py-3">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className={`min-w-0 underline-offset-4 group-hover:underline ${needsYou ? "font-bold" : "font-semibold"}`}>{customerName}</span>
            <span className="text-xs text-tinta-2 tabular-nums">{formatMoment(latest.at, now)}</span>
          </p>
          <p className={`line-clamp-2 text-sm wrap-anywhere ${needsYou ? "" : "text-tinta-2"}`}>
            {WRITER[latest.sender]}
            {latest.text}
          </p>
          <ChatState {...chat} isPaused={isPaused} />
        </ConsoleLink>
      </li>
    ))}
  </ul>
);
