import type { ActiveRun } from "@/agent/trace/runs";
import { formatMoment } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { openTaskNote } from "@/ui/stage/sentences";
import { tellProgress } from "@/ui/trace/run";
import { TypingDots } from "@/ui/typing-dots";
import { ConsoleLink, TextLink } from "./link";

// Yang sedang dikerjakan agen saat ini, menuju Jejaknya.
export const WorkingList = ({ runs, now }: { runs: ActiveRun[]; now: Date }) =>
  runs.length > 0 ? (
    <ul className="mt-3 bg-kertas shadow-kertas">
      {runs.map(({ id, goal, startedAt, lastStep }) => (
        <li key={id} className="not-first:border-t-[1.5px] not-first:border-garis">
          <ConsoleLink href={`/jejak/${id}`} className="group block border-l-4 border-agen py-3 pr-5 pl-4 hover:bg-air">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 font-bold wrap-anywhere group-hover:underline">{goal}</span>
              <span className="text-sm text-tinta-2 tabular-nums">{`sejak ${formatMoment(startedAt, now)}`}</span>
            </p>
            <p className="mt-0.5 flex items-center gap-2 text-sm">
              <TypingDots className="bg-agen" /> <span className="min-w-0">{lastStep ? tellProgress(lastStep) : "Belum ada langkah yang selesai."}</span>
            </p>
          </ConsoleLink>
        </li>
      ))}
    </ul>
  ) : (
    <p className="mt-1">Tidak ada yang sedang dikerjakan. Restu mulai begitu ada pesan pelanggan atau perintahmu.</p>
  );

export type HeldChat = { id: string; customerName: string; isTakenOver: boolean; isOnHold: boolean; unanswered: string[]; openTask: string | null };

const CHATS_SHOWN = 4;

// Percakapan yang tidak akan dilanjutkan Restu: yang dipegang pemilik, yang ditahan selama Restu dijeda, dan yang berhenti
// sebelum selesai. Yang belum diurus bisa juga sebuah pembayaran atau kiriman, tanpa pesan yang menunggu.
export const needsOwner = ({ isTakenOver, unanswered, openTask }: HeldChat) => !isTakenOver || unanswered.length > 0 || openTask !== null;

function stateOf({ isTakenOver, isOnHold, unanswered, openTask }: HeldChat): string {
  if (isOnHold) return unanswered.length > 0 ? "belum dijawab" : "ditahan";
  if (!isTakenOver) return "belum selesai";
  return unanswered.length > 0 ? "menunggu balasanmu" : openTask ? "menunggu kamu kembalikan" : "sudah kamu balas";
}

// Tiap orang dengan wajahnya, dan kalimat terakhirnya di balonnya sendiri. Yang belum diurus bukan ucapannya, jadi ditulis di
// luar balon.
export const HeldList = ({ chats }: { chats: HeldChat[] }) => (
  <>
    <ul className="mt-3 grid grid-cols-1 gap-4">
      {chats.slice(0, CHATS_SHOWN).map((chat) => {
        const said = chat.unanswered.at(-1);
        return (
          <li key={chat.id}>
            <ConsoleLink href={`/percakapan/${chat.id}`} className="group flex items-start gap-3 rounded-m outline-offset-4">
              <Avatar name={chat.customerName} />
              <div className="min-w-0 grow">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 font-bold wrap-anywhere group-hover:underline">{chat.customerName}</span>
                  <span className="text-sm font-semibold">{stateOf(chat)}</span>
                </p>
                {said && (
                  <p className="mt-1 w-fit max-w-full rounded-l rounded-tl-none bg-kertas px-4 py-2.5 shadow-kertas motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5">
                    <span className="line-clamp-2 wrap-anywhere">{said}</span>
                  </p>
                )}
                {chat.openTask && <p className="mt-1.5 text-sm">{openTaskNote(chat.openTask, chat.isTakenOver, chat.isOnHold)}</p>}
              </div>
            </ConsoleLink>
          </li>
        );
      })}
    </ul>
    {chats.length > CHATS_SHOWN && <TextLink href="/percakapan">{`Lihat ${chats.length - CHATS_SHOWN} lainnya di Percakapan`}</TextLink>}
  </>
);
