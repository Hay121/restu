"use client";

import { useEffect, useRef, useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { StageView } from "@/agent/trace/stage";
import { formatRupiah } from "@/lib/money";
import { OrderStatusLabel } from "@/ui/order-status";
import { ApprovalCard } from "./approval-card";
import { DecidedCard, EarlierDecisions } from "./decided-card";
import { DeskHead } from "./desk-head";
import { News } from "./news";
import { QuestionCard } from "./question-card";
import { ReplyCard } from "./reply-card";
import type { Act } from "@/ui/use-action";

type Order = StageView["orders"][number];
type Props = {
  stage: StageView;
  ownerName: string;
  customerName: string;
  isLoading: boolean;
  act: Act;
  onOpenChat: (customerId: string) => void;
};

// Meja pemilik: yang harus ia putuskan di seluruh toko, lalu balasan, kabar, dan pesanan pelanggan yang sedang dibuka.
export function Desk({ stage, ownerName, customerName, isLoading, act, onOpenChat }: Props) {
  const { customerId, conversation, activity, approvals, awaitingReply, orders, runs } = stage;
  const pending = approvals.filter(({ status }) => status === "pending");
  const [lastDecided, ...earlier] = approvals.filter(({ status }) => status !== "pending");
  const othersAwaiting = awaitingReply.filter((customer) => customer.customerId !== customerId);
  // Selama run-nya menunggu, yang tampil kartunya, bukan kabarnya.
  const isBusy = activity === "working" || activity === "stopping";
  const hasNews = isBusy || (runs[0] !== undefined && runs[0].status !== "waiting_approval");
  const isTakenOver = conversation?.isTakenOver === true;
  // Balasan yang sedang ditulis, menurut percakapannya. Tidak hilang saat pelanggan lain dibuka.
  const [replies, setReplies] = useState<Record<string, string>>({});

  const panel = useRef<HTMLDivElement>(null);
  const firstPendingId = pending[0]?.id;
  useEffect(() => {
    if (firstPendingId || isTakenOver) panel.current?.scrollTo({ top: 0 });
  }, [firstPendingId, isTakenOver]);

  // Tombol yang baru ditekan hilang bersama kartunya, jadi fokusnya dipindahkan ke kartu yang sudah dicap.
  const decidedHeading = useRef<HTMLHeadingElement>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  async function decide(approvalId: string, decision: OwnerDecision) {
    const refusal = await act(`approvals/${approvalId}/decide`, { decision });
    if (refusal === null) {
      setFreshId(approvalId);
      requestAnimationFrame(() => decidedHeading.current?.focus());
    }
    return refusal;
  }

  return (
    <section aria-label="Meja pemilik" className="flex h-full flex-col overflow-hidden rounded-l border border-garis">
      <DeskHead key={customerId} stage={stage} customerName={customerName} isLoading={isLoading} act={act} />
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
        {conversation?.isTakenOver && (
          <ReplyCard
            key={conversation.id}
            customerName={customerName}
            unanswered={conversation.unanswered}
            text={replies[conversation.id] ?? ""}
            onText={(text) => setReplies((current) => ({ ...current, [conversation.id]: text }))}
            onReply={(text) => act(`conversations/${conversation.id}/reply`, { text, messagesSeen: conversation.unanswered.length })}
          />
        )}
        {othersAwaiting.length > 0 && (
          <ul className="mt-3 rounded-m bg-manual-lembut px-4 py-2 text-sm">
            {othersAwaiting.map((customer) => (
              <li key={customer.customerId} className="flex flex-wrap items-center justify-between gap-x-3">
                {customer.customerName} menunggu balasanmu
                <button type="button" onClick={() => onOpenChat(customer.customerId)} className="min-h-11 cursor-pointer font-semibold underline underline-offset-4">
                  Buka percakapan
                </button>
              </li>
            ))}
          </ul>
        )}
        {lastDecided && (
          <DecidedCard key={lastDecided.id} approval={lastDecided} ownerName={ownerName} isFresh={lastDecided.id === freshId} headingRef={decidedHeading} />
        )}
        <div aria-live="polite">
          {hasNews && <News key={customerId} stage={stage} onRetry={() => act(`conversations/${conversation?.id}/retry`)} />}
          {!hasNews && !isTakenOver && approvals.length === 0 && (
            <p className="mt-3 text-tinta-2">
              {isLoading ? "Membuka data pelanggan…" : `Belum ada yang perlu kamu putuskan. ${stage.agent.isPaused ? "Restu sedang dijeda." : "Restu sedang berjaga."}`}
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
