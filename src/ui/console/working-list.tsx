import type { ActiveRun } from "@/agent/trace/runs";
import { formatMoment } from "@/lib/time";
import { openTaskNote } from "@/ui/stage/sentences";
import { ConsoleLink } from "./link";

type Row = { key: string; href: string; title: string; state: string; needsYou?: boolean; text?: string };

export const WorkingList = ({ runs, now }: { runs: ActiveRun[]; now: Date }) =>
  runs.length > 0 ? (
    <Rows
      rows={runs.map(({ id, goal, startedAt, lastStep }) => ({
        key: id,
        href: `/jejak/${id}`,
        title: goal,
        state: `sejak ${formatMoment(startedAt, now)}`,
        text: lastStep ?? "Belum ada langkah yang selesai.",
      }))}
    />
  ) : (
    <p className="mt-2 text-tinta-2">Tidak ada yang sedang dikerjakan. Restu mulai begitu ada pesan pelanggan atau perintahmu.</p>
  );

type HeldChat = { id: string; customerName: string; isTakenOver: boolean; unanswered: string[]; openTask: string | null };

// Percakapan yang tidak akan dilanjutkan Restu: yang dipegang pemilik, dan yang berhenti sebelum selesai. Yang belum diurus
// bisa juga sebuah pembayaran atau kiriman, tanpa pesan yang menunggu.
export const HeldList = ({ chats }: { chats: HeldChat[] }) => (
  <Rows
    rows={chats.map(({ id, customerName, isTakenOver, unanswered, openTask }) => ({
      key: id,
      href: `/percakapan/${id}`,
      title: customerName,
      state: !isTakenOver ? "belum selesai" : unanswered.length > 0 ? "menunggu balasanmu" : openTask ? "menunggu kamu kembalikan" : "sudah kamu balas",
      needsYou: !isTakenOver || unanswered.length > 0 || openTask !== null,
      text: openTask ? openTaskNote(openTask, isTakenOver) : unanswered.at(-1),
    }))}
  />
);

const Rows = ({ rows }: { rows: Row[] }) => (
  <ul className="mt-2 divide-y divide-garis rounded-m border border-garis bg-permukaan">
    {rows.map(({ key, href, title, state, needsYou, text }) => (
      <li key={key}>
        <ConsoleLink href={href} className="group block px-4 py-3 underline-offset-4">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold group-hover:underline">{title}</span>
            <span className={`text-sm ${needsYou ? "font-semibold" : "text-tinta-2"}`}>{state}</span>
          </p>
          {text && <p className="line-clamp-2 text-sm text-tinta-2">{text}</p>}
        </ConsoleLink>
      </li>
    ))}
  </ul>
);
