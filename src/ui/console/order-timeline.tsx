import { CalendarClock } from "lucide-react";
import type { OrderView } from "@/domain/orders/detail";
import { formatWib } from "@/lib/time";
import { Printout } from "@/ui/paper/printout";
import { Unbroken } from "@/ui/unbroken";
import { ActorLine, actorLook } from "./actor";

type Props = { events: OrderView["timeline"]; followUp?: OrderView["followUp"] };

// Perjalanan pesanan. Warna relnya menunjukkan siapa yang melakukannya: agen sendiri, agen atas restumu, atau orang.
export const OrderTimeline = ({ events, followUp }: Props) => (
  <Printout className="mt-3">
    <ol className="grid gap-3.5 py-1">
      {events.map(({ id, at, text, actor, ...event }) => (
        <li key={id} className={`border-l-4 pl-[12px] wrap-anywhere ${actor ? actorLook({ actor, ...event }).rail : "border-arsip-garis"}`}>
          <p className="leading-snug font-bold">
            <Unbroken text={text} />
          </p>
          {actor ? <ActorLine actor={actor} {...event} time={formatWib(at)} /> : <p className="text-sm text-arsip-teks">{formatWib(at)}</p>}
        </li>
      ))}
    </ol>
    {followUp && (
      <p className="mt-3 flex items-start gap-2 bg-kertas px-3 py-2 text-sm">
        <CalendarClock size={18} strokeWidth={2} className="mt-px shrink-0" aria-hidden /> {`Restu memeriksanya lagi ${formatWib(followUp.at)}. Catatannya: ${followUp.note}`}
      </p>
    )}
    {events.some(({ actor }) => !actor) && (
      <p className="mt-3 text-sm text-arsip-teks">Langkah tanpa nama terjadi sebelum Restu mencatat, jadi pelakunya tidak tercatat.</p>
    )}
  </Printout>
);
