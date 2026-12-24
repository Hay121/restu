"use client";

import { Bot, CircleX, Hand, LoaderCircle, Stamp, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { StageView } from "@/agent/trace/stage";
import { formatRupiah } from "@/lib/money";
import { formatClock } from "@/lib/time";
import { OrderStatusLabel } from "@/ui/order-status";
import { ApprovalCard } from "./approval-card";
import { DecidedCard, EarlierDecisions } from "./decided-card";
import { QuestionCard } from "./question-card";

type Order = StageView["orders"][number];
type Run = StageView["runs"][number];
type Props = {
  ownerName: string;
  customerId: string;
  customerName: string;
  approvals: StageView["approvals"];
  orders: Order[];
  latestRun: Run | undefined;
  isLoading: boolean;
  isWorking: boolean;
  onDecide: (approvalId: string, decision: OwnerDecision) => Promise<string | null>;
  onOpenChat: (customerId: string) => void;
};

// Meja pemilik: yang harus ia putuskan di seluruh toko, lalu kabar dan pesanan pelanggan yang sedang dibuka.
export function Desk({ ownerName, customerId, customerName, approvals, orders, latestRun, isLoading, isWorking, onDecide, onOpenChat }: Props) {
  const pending = approvals.filter(({ status }) => status === "pending");
  const [lastDecided, ...earlier] = approvals.filter(({ status }) => status !== "pending");
  // Selama run-nya menunggu, yang tampil kartunya, bukan kabarnya.
  const hasNews = isWorking || (latestRun !== undefined && latestRun.status !== "waiting_approval");

  const panel = useRef<HTMLDivElement>(null);
  const firstPendingId = pending[0]?.id;
  useEffect(() => {
    if (firstPendingId) panel.current?.scrollTo({ top: 0 });
  }, [firstPendingId]);

  // Tombol yang baru ditekan hilang bersama kartunya, jadi fokusnya dipindahkan ke kartu yang sudah dicap.
  const decidedHeading = useRef<HTMLHeadingElement>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  async function decide(approvalId: string, decision: OwnerDecision) {
    const refusal = await onDecide(approvalId, decision);
    if (refusal === null) {
      setFreshId(approvalId);
      requestAnimationFrame(() => decidedHeading.current?.focus());
    }
    return refusal;
  }

  return (
    <section aria-label="Meja pemilik" className="flex h-full flex-col overflow-hidden rounded-l border border-garis">
      <h2 className="px-4 pt-4 text-lg font-bold">Meja pemilik</h2>
      <div ref={panel} className="panel-gulung min-h-0 flex-1 px-4 pb-4" tabIndex={0} role="group" aria-label="Keputusan, kabar, dan pesanan">
        <div className="mt-3 grid grid-cols-1 gap-3 empty:hidden">
          {pending.map((approval) => {
            const Card = approval.isQuestion ? QuestionCard : ApprovalCard;
            return (
              <Card
                key={approval.id}
                approval={approval}
                isFirst={approval.id === firstPendingId}
                onDecide={(decision) => decide(approval.id, decision)}
                onOpenChat={approval.customerId === customerId ? null : () => onOpenChat(approval.customerId)}
              />
            );
          })}
        </div>
        {lastDecided && (
          <DecidedCard key={lastDecided.id} approval={lastDecided} ownerName={ownerName} isFresh={lastDecided.id === freshId} headingRef={decidedHeading} />
        )}
        <div aria-live="polite">
          {hasNews && <News {...newsOf(latestRun, isWorking)} />}
          {!hasNews && approvals.length === 0 && (
            <p className="mt-2 text-tinta-2">
              {isLoading ? "Membuka data pelanggan…" : "Belum ada yang perlu kamu putuskan. Restu sedang berjaga."}
            </p>
          )}
        </div>
        {earlier.length > 0 && <EarlierDecisions approvals={earlier} />}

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
    return { icon: Hand, tone: "text-manual", title: "Dihentikan", text: `Restu berhenti karena ${run.error}.`, time };
  }
  const text = run.summary || "Pesan pelanggan sudah ditangani.";
  if (calls.some(({ approval }) => approval?.status === "approved" || approval?.status === "edited_approved")) {
    return { icon: Stamp, tone: "text-restu", title: "Selesai dengan restumu", text, time };
  }
  return { icon: Bot, tone: "text-agen", title: "Dikerjakan otomatis", text, time };
}

function OrderCard(order: Order) {
  const { code, status, items, totalIdr, refund, delivery, payUrl } = order;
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
      {/* Barangnya disebut, supaya yang dananya sudah kembali tidak ikut dikemas. */}
      {refund && (
        <dl className="mt-1 text-sm">
          <Line label={`Dikembalikan: ${refund.goods}`} amountIdr={-refund.amountIdr} />
        </dl>
      )}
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
