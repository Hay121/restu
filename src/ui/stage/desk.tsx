import { Bot, CircleX, Hand, Hourglass, LoaderCircle, type LucideIcon } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { formatRupiah } from "@/lib/money";
import { formatClock } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";

type Order = StageView["orders"][number];
type Run = StageView["runs"][number];
type Props = { customerName: string; orders: Order[]; latestRun: Run | undefined; isLoading: boolean; isWorking: boolean };

// Meja pemilik: kabar dari agen, lalu pesanan pelanggan yang sedang dibuka.
export function Desk({ customerName, orders, latestRun, isLoading, isWorking }: Props) {
  return (
    <section aria-label="Meja pemilik" className="flex h-full flex-col overflow-hidden rounded-l border border-garis">
      <h2 className="px-4 pt-4 text-lg font-bold">Meja pemilik</h2>
      <div className="panel-gulung min-h-0 flex-1 px-4 pb-4" tabIndex={0} role="group" aria-label="Kabar dan pesanan">
        <div aria-live="polite">
          {latestRun || isWorking ? (
            <News {...newsOf(latestRun, isWorking)} />
          ) : (
            <p className="mt-2 text-tinta-2">
              {isLoading ? "Membuka data pelanggan…" : "Restu sedang berjaga. Belum ada pesan dari pelanggan ini."}
            </p>
          )}
        </div>

        <h3 className="mt-6 font-bold">Pesanan {customerName}</h3>
        {orders.length === 0 ? (
          <p className="mt-2 text-tinta-2">{isLoading ? "Membuka pesanan…" : "Belum pernah memesan."}</p>
        ) : (
          <ul className="mt-2 grid grid-cols-1 gap-3">
            {orders.map((order) => (
              <OrderCard key={order.code} {...order} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type NewsItem = { icon: LucideIcon; tone: string; title: string; text: string; time?: string };

const News = ({ icon: Icon, tone, title, text, time }: NewsItem) => (
  <div className="mt-3 rounded-m border border-garis bg-permukaan p-4 shadow-kartu">
    <p className={`flex items-center gap-2 font-semibold ${tone}`}>
      <Icon size={20} strokeWidth={1.75} aria-hidden /> {title}
      {time && <span className="ml-auto text-xs font-normal text-tinta-2">{time}</span>}
    </p>
    <p className="mt-1">{text}</p>
  </div>
);

function newsOf(run: Run | undefined, isWorking: boolean): NewsItem {
  const calls = run?.events.filter((event) => event.kind === "tool") ?? [];
  if (!run || isWorking) {
    const lastCall = run?.finishedAt ? undefined : calls.at(-1);
    const text = lastCall?.sentence ?? "Restu membaca pesan pelanggan.";
    return { icon: LoaderCircle, tone: "text-agen", title: "Sedang dikerjakan", text };
  }

  // Kabar ini ditulis saat agen selesai. Jamnya menunjukkan apa saja yang terjadi sesudahnya, misalnya pembayaran.
  const time = run.finishedAt ? formatClock(new Date(run.finishedAt)) : undefined;
  if (run.status === "failed") {
    return { icon: CircleX, tone: "text-tinta", title: "Belum berhasil", text: `Restu berhenti karena ${run.error}. Pelanggan sudah diberi tahu.`, time };
  }
  if (run.status === "cancelled") {
    return { icon: Hand, tone: "text-manual", title: "Dihentikan", text: "Restu berhenti karena kamu mengambil alih atau menjedanya.", time };
  }
  const heldBack = calls.map(({ decision }) => decision).find((decision) => decision?.kind === "REQUIRE_APPROVAL");
  if (heldBack) {
    return { icon: Hourglass, tone: "text-tunggu", title: "Perlu keputusanmu", text: `${heldBack.reason} Restu belum mengerjakannya.`, time };
  }
  return { icon: Bot, tone: "text-agen", title: "Dikerjakan otomatis", text: run.summary || "Pesan pelanggan sudah ditangani.", time };
}

function OrderCard(order: Order) {
  const { code, status, items, totalIdr, delivery, payUrl } = order;
  return (
    <li className="rounded-m border border-garis bg-permukaan p-4">
      <p className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="font-semibold">{code}</span>
        <OrderStatusLabel status={status} />
      </p>
      <dl className="mt-2 grid grid-cols-1 gap-1 text-sm">
        {items.map(({ name, qty, note, totalIdr: lineTotal }, index) => (
          <Line key={index} label={`${qty} ${name}${note ? ` (${note})` : ""}`} amountIdr={lineTotal} />
        ))}
        {order.discountIdr > 0 && <Line label={`Diskon ${order.discountPct}%`} amountIdr={-order.discountIdr} />}
        {delivery && <Line label={`Ongkir ${delivery}`} amountIdr={order.shippingCostIdr} />}
      </dl>
      <p className="mt-2 flex flex-wrap gap-x-3 border-t border-garis pt-2 font-semibold">
        Total <span className="ml-auto tabular-nums">{formatRupiah(totalIdr)}</span>
      </p>
      {payUrl && (
        <a href={payUrl} target="_blank" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
          Buka halaman bayar
        </a>
      )}
    </li>
  );
}

// Nominalnya turun ke baris berikut bila hurufnya dibesarkan sampai tidak muat.
const Line = ({ label, amountIdr }: { label: string; amountIdr: number }) => (
  <div className="flex flex-wrap gap-x-3">
    <dt className="min-w-0 flex-1 basis-20 text-pretty text-tinta-2">{label}</dt>
    <dd className="ml-auto tabular-nums">{formatRupiah(amountIdr)}</dd>
  </div>
);
