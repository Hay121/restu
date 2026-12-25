"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { StageView } from "@/agent/trace/stage";
import type { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { MissionBox } from "@/ui/mission-box";
import { TourLink } from "@/ui/tour/tour-link";
import type { CardApproval } from "./card-frame";
import { DecidedCard, EarlierDecisions } from "./decided-card";
import { DeskHead } from "./desk-head";
import { News } from "./news";
import { OrderCard } from "./order-card";
import { PendingCard } from "./pending-card";
import { ReplyCard } from "./reply-card";
import type { Act } from "@/ui/use-action";

type Props = {
  stage: StageView;
  ownerName: string;
  customerName: string;
  isLoading: boolean;
  act: Act;
  onOpenChat: (customerId: string) => void;
  ordersWanted?: object | null; // Permintaan untuk memperlihatkan pesanannya. Tiap permintaan objek baru.
  mission: { templates: typeof MISSION_TEMPLATES; text: string; onText: (text: string) => void; sendRef: RefObject<HTMLButtonElement | null> };
};

// Meja pemilik: yang harus ia putuskan di seluruh toko, lalu balasan, kabar, perintah untuk Restu, dan pesanan pelanggan yang
// sedang dibuka.
export function Desk({ stage, ownerName, customerName, isLoading, act, onOpenChat, ordersWanted = null, mission }: Props) {
  const { customerId, conversation, approvals, awaitingReply, orders } = stage;
  const pending = approvals.filter(({ status }) => status === "pending");
  const [lastDecided, ...earlier] = approvals.filter(({ status }) => status !== "pending");
  const othersAwaiting = awaitingReply.filter((customer) => customer.customerId !== customerId);
  // Selama run-nya menunggu, yang tampil kartunya, bukan kabarnya.
  const { run, activity } = newsworthy(stage);
  const hasNews = activity === "working" || activity === "stopping" || activity === "stuck" || (run !== undefined && run.status !== "waiting_approval");
  const isTakenOver = conversation?.isTakenOver === true;
  // Balasan yang sedang ditulis, menurut percakapannya. Tidak hilang saat pelanggan lain dibuka.
  const [replies, setReplies] = useState<Record<string, string>>({});

  const panel = useRef<HTMLDivElement>(null);
  const firstPendingId = pending[0]?.id;
  useEffect(() => {
    if (firstPendingId || isTakenOver) panel.current?.scrollTo({ top: 0 });
  }, [firstPendingId, isTakenOver]);

  // Menunggu sampai pesanannya terbaca, dan hanya sekali: berpindah pelanggan sesudahnya tidak ikut menggeser panelnya.
  // Yang digulung hanya panel ini. scrollIntoView ikut menggulung halamannya.
  const ordersTitle = useRef<HTMLHeadingElement>(null);
  const shown = useRef(ordersWanted);
  useEffect(() => {
    if (ordersWanted === shown.current || isLoading) return;
    shown.current = ordersWanted;
    const { current: title } = ordersTitle;
    title?.focus({ preventScroll: true });
    panel.current?.scrollBy({ top: (title?.getBoundingClientRect().top ?? 0) - panel.current.getBoundingClientRect().top - 12 });
  }, [ordersWanted, isLoading]);

  const [freshId, setFreshId] = useState<string | null>(null);
  async function decide(approvalId: string, decision: OwnerDecision) {
    const refusal = await act(`approvals/${approvalId}/decide`, { decision });
    if (refusal === null) setFreshId(approvalId);
    return refusal;
  }

  return (
    <section aria-label="Meja pemilik" className="flex h-full flex-col overflow-hidden rounded-l border border-garis">
      <DeskHead key={customerId} stage={stage} customerName={customerName} isLoading={isLoading} act={act} />
      {/* Tombol kartunya menempel di dasar panel, jadi jarak bawah panelnya ikut ditutup. */}
      <div ref={panel} className="panel-gulung min-h-0 flex-1 px-4 pb-4 [--dasar-lekat:-1rem] @max-3xs:px-2" tabIndex={0} role="group" aria-label="Keputusan, kabar, dan pesanan">
        <div className="mt-3 grid grid-cols-1 gap-3 empty:hidden">
          {pending.map((approval) => (
            <PendingCard
              key={approval.id}
              approval={approval}
              isFirst={approval.id === firstPendingId}
              onDecide={(decision) => decide(approval.id, decision)}
              source={<ChatButton {...approval} openedId={customerId} onOpen={onOpenChat} />}
            />
          ))}
        </div>
        {conversation?.isTakenOver && (
          <ReplyCard
            key={conversation.id}
            customerName={customerName}
            unanswered={conversation.unanswered}
            openTask={conversation.openTask}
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
        {lastDecided && <DecidedCard key={lastDecided.id} approval={lastDecided} ownerName={ownerName} isFresh={lastDecided.id === freshId} />}
        <div aria-live="polite">
          {hasNews && <News key={customerId} run={run} activity={activity} chat={stage.chat} onRetry={() => act(`conversations/${conversation?.id}/retry`)} />}
          {hasNews && run?.status === "failed" && <TourLink />}
          {!hasNews && !isTakenOver && approvals.length === 0 && (
            <p className="mt-3 text-tinta-2">
              {isLoading ? "Membuka data pelanggan…" : `Belum ada yang perlu kamu putuskan. ${stage.agent.isPaused ? "Restu sedang dijeda." : "Restu sedang berjaga."}`}
            </p>
          )}
        </div>
        {earlier.length > 0 && <EarlierDecisions approvals={earlier} />}
        <div className="mt-3">
          <MissionBox {...mission} isBusy={stage.isMissionActive} onSend={(text) => act("missions", { text })} />
        </div>

        <h3 ref={ordersTitle} tabIndex={-1} className="mt-6 font-bold">
          Pesanan {customerName}
        </h3>
        {orders.length === 0 ? (
          <p className="mt-2 text-tinta-2">{isLoading ? "Membuka pesanan…" : "Belum pernah memesan."}</p>
        ) : (
          <ul className="mt-2 grid grid-cols-1 gap-3">
            {orders.map((order) => (
              <OrderCard key={order.code} order={order} act={act} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

// Yang dikabarkan: percakapan yang dibuka selama urusannya belum beres, selain itu run teratas di Jejak, termasuk misi.
function newsworthy({ activity, runs, stuckRun, agent }: StageView): Pick<StageView, "activity"> & { run: StageView["runs"][number] | undefined } {
  const [latest] = runs;
  if (activity === "stuck") return { activity, run: stuckRun ?? undefined };
  if (activity !== "idle" && activity !== "waiting") return { activity, run: runs.find(({ trigger }) => trigger !== "owner_mission") };
  if (latest?.status === "running") return { activity: agent.isPaused ? "stopping" : "working", run: latest };
  return { activity, run: latest };
}

// Hanya untuk percakapan yang belum terbuka. Kartu dari misi tidak punya percakapan.
function ChatButton({ customerId, customerName, openedId, onOpen }: CardApproval & { openedId: string; onOpen: (customerId: string) => void }) {
  if (!customerId || customerId === openedId) return null;
  return (
    <button type="button" onClick={() => onOpen(customerId)} className="min-h-11 scroll-mb-44 cursor-pointer text-sm font-semibold underline underline-offset-4">
      Buka percakapan {customerName}
    </button>
  );
}
