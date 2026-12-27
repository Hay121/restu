import type { ChatRow } from "@/agent/console/chats";
import type { ConsoleCard } from "@/agent/console/decisions";
import { formatMoment } from "@/lib/time";
import { CalmDesk } from "@/ui/art/scenes";
import { Avatar } from "@/ui/avatar";
import { Unbroken } from "@/ui/unbroken";
import { ChatState } from "./chat-state";
import { ConsoleLink } from "./link";
import { EmptyState, Section } from "./page";
import { Rows } from "./rows";
import { WaitingChat, WRITER } from "./waiting-chat";

const OTHERS = "selebihnya";

// cards: Kartu Restu di toko ini, untuk menyebut sisa waktunya.
type Props = { chats: ChatRow[]; cards?: ConsoleCard[]; isPaused: boolean; now: Date };

// Dua tumpukan di atas meja: yang menunggu pemilik, dan yang tidak perlu ia pikirkan. Di ponsel yang kedua ada di bawah,
// jadi wajah-wajahnya sudah diperlihatkan di atas. Yang diblokir tidak dijawab siapa pun, jadi dipisah. Lebarnya mengikuti
// isinya: bila banyak yang menunggu, atau tidak ada tumpukan kedua, orangnya dijajarkan dua kolom.
export function ChatList({ chats, cards = [], isPaused, now }: Props) {
  const waiting = chats.filter(({ needsYou }) => needsYou);
  const held = chats.filter(({ needsYou, isTakenOver }) => !needsYou && isTakenOver);
  const rest = chats.filter(({ needsYou, isTakenOver }) => !needsYou && !isTakenOver);
  const others = rest.filter(({ isBlocked }) => !isBlocked);
  const blocked = rest.filter(({ isBlocked }) => isBlocked);
  const isPaired = waiting.length > 2 || rest.length === 0;
  const columns = rest.length === 0 ? "" : isPaired ? "@3xl:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]" : "@3xl:grid-cols-2";
  const cardOf = (id: string) => cards.find(({ conversationId, status }) => conversationId === id && status === "pending");
  return (
    <>
      {waiting.length > 0 && others.length > 0 && <JumpToOthers chats={others} isPaused={isPaused} />}
      <div className={`mt-4 grid grid-cols-1 gap-x-10 gap-y-10 @3xl:mt-5 @3xl:items-start ${columns}`}>
        <div className="grid grid-cols-1 gap-y-10">
          {waiting.length > 0 ? (
            <Section title="Menunggu kamu">
              <ul className={`mt-4 grid grid-cols-1 gap-x-8 gap-y-7 ${isPaired ? "@3xl:grid-cols-2" : ""}`}>
                {waiting.map((chat, index) => (
                  <WaitingChat key={chat.id} chat={chat} card={cardOf(chat.id)} isFirst={index === 0} isPaused={isPaused} now={now} />
                ))}
              </ul>
            </Section>
          ) : (
            <EmptyState scene={CalmDesk} text="Tidak ada yang menunggumu. Kalau ada yang perlu kamu putuskan atau balas, orangnya muncul di sini." />
          )}
          {held.length > 0 && <CalmGroup title="Kamu yang melayani" chats={held} isPaused={isPaused} now={now} />}
        </div>
        {rest.length > 0 && (
          <div id={OTHERS} className="grid scroll-mt-24 grid-cols-1 gap-y-10">
            {others.length > 0 && <CalmGroup title={isPaused ? "Restu dijeda" : "Ditangani Restu"} chats={others} isPaused={isPaused} now={now} />}
            {blocked.length > 0 && <CalmGroup title="Diblokir" chats={blocked} isPaused={isPaused} now={now} />}
          </div>
        )}
      </div>
    </>
  );
}

const JumpToOthers = ({ chats, isPaused }: Pick<Props, "chats" | "isPaused">) => (
  <a href={`#${OTHERS}`} className="mt-1 inline-flex min-h-11 items-center gap-2.5 font-semibold underline decoration-[1.5px] underline-offset-4 @3xl:hidden">
    <span className="flex *:rounded-full *:ring-2 *:ring-meja *:not-first:-ml-2.5">
      {chats.slice(0, 3).map(({ id, customerName }) => (
        <span key={id}>
          <Avatar name={customerName} size="s" />
        </span>
      ))}
    </span>
    {isPaused ? `Lihat ${chats.length} lainnya` : `${chats.length} ditangani Restu`}
  </a>
);

const CalmGroup = ({ title, chats, ...rest }: Omit<Props, "cards"> & { title: string }) => (
  <Section title={title}>
    <Rows className="mt-3">
      {chats.map((chat) => (
        <CalmChat key={chat.id} {...chat} {...rest} />
      ))}
    </Rows>
  </Section>
);

// Seperti daftar di aplikasi chat: wajah, nama, jam, dan kalimat terakhirnya. Keadaannya ditulis hanya bila berbeda dari
// judul kelompoknya.
function CalmChat({ id, customerName, latest, isPaused, now, ...chat }: ChatRow & Omit<Props, "chats" | "cards">) {
  const isAsTitled = chat.isTakenOver || chat.activity === "idle";
  return (
    <li className="group relative flex items-start gap-3.5 px-4 py-3.5 transition-colors not-first:border-t-[1.5px] not-first:border-garis hover:bg-air">
      <Avatar name={customerName} />
      <div className="min-w-0 grow">
        <p className="flex items-baseline justify-between gap-x-3">
          <span className="min-w-0 wrap-anywhere">
            <ConsoleLink href={`/percakapan/${id}`} className="font-bold outline-none after:absolute after:inset-0 focus-visible:after:outline-3 focus-visible:after:-outline-offset-3">
              {customerName}
            </ConsoleLink>
          </span>
          <span className="shrink-0 text-sm text-tinta-2 tabular-nums">{formatMoment(latest.at, now)}</span>
        </p>
        <p className="line-clamp-2 text-sm wrap-anywhere text-tinta-2">
          {WRITER[latest.sender]}
          <Unbroken text={latest.text} />
        </p>
        {!isAsTitled && (
          <p className="mt-1">
            <ChatState {...chat} isPaused={isPaused} />
          </p>
        )}
      </div>
    </li>
  );
}
