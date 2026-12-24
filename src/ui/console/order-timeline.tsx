import type { OrderView } from "@/domain/orders/detail";
import { formatWib } from "@/lib/time";
import { ActorLine, actorLook } from "./actor";

// Perjalanan pesanan. Warna relnya menunjukkan siapa yang melakukannya: agen sendiri, agen atas restumu, atau orang.
export const OrderTimeline = ({ events }: { events: OrderView["timeline"] }) => (
  <>
    <ol className="mt-3 grid gap-3">
      {events.map(({ id, at, text, actor, ...event }) => (
        <li key={id} className={`border-l-4 pl-3 ${actor ? actorLook({ actor, ...event }).rail : "border-garis"}`}>
          <p>{text}</p>
          {actor ? <ActorLine actor={actor} {...event} time={formatWib(at)} /> : <p className="text-xs text-tinta-2">{formatWib(at)}</p>}
        </li>
      ))}
    </ol>
    {events.some(({ actor }) => !actor) && (
      <p className="mt-3 text-sm text-tinta-2">Langkah tanpa nama terjadi sebelum Restu mencatat, jadi pelakunya tidak tercatat.</p>
    )}
  </>
);
