"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { StageView } from "@/agent/trace/stage";
import type { MissionTemplate } from "@/domain/demo/scenarios";
import { CalmDesk } from "@/ui/art/scenes";
import { MissionBox } from "@/ui/mission-box";
import { TourLink } from "@/ui/tour/tour-link";
import type { Act } from "@/ui/use-action";
import { AwaitingSlips } from "./awaiting-slips";
import type { CardApproval } from "./card-frame";
import { DecidedCard, EarlierDecisions } from "./decided-card";
import { DeskHead } from "./desk-head";
import { HowToPlay } from "./how-to-play";
import { MissionOrder } from "./mission-order";
import { News } from "./news";
import { OrderCard } from "./order-card";
import { PendingCard } from "./pending-card";
import { ReplyCard } from "./reply-card";
import { RestuSays } from "./restu-says";
import { eventsAfter, hasReplied, resultsOf } from "./results";
import { scrollerOf, useWholeCard } from "./scroller";
import { newsworthy, speechOf } from "./speech";
import { hasBill } from "./use-guide";
import { useSteady } from "./use-steady";

type Props = {
  stage: StageView;
  ownerName: string;
  customerName: string;
  isLoading: boolean;
  act: Act;
  onOpenChat: (customerId: string) => void;
  ordersWanted?: object | null; // Permintaan untuk memperlihatkan pesanannya. Tiap permintaan objek baru.
  isGuideDone?: boolean;
  isNew?: boolean; // Belum ada yang terjadi di toko ini. Pesanan lama dan kotak perintahnya menunggu sampai ada.
  isReplay?: boolean; // Mode Tur. Di layar pendek, kotak perintah yang tidak dipakai disembunyikan.
  mission: { templates: readonly MissionTemplate[]; text: string; onText: (text: string) => void; sendRef: RefObject<HTMLButtonElement | null> };
};

// Meja pemilik: yang harus ia putuskan di seluruh toko, lalu balasan, kabar, dan pesanan pelanggan yang sedang dibuka. Kotak
// perintahnya tetap di dasar meja. Di ponsel seluruh mejanya yang menggulung, supaya layar yang pendek cukup untuk satu kartu.
export function Desk({ stage, ownerName, customerName, isLoading, act, onOpenChat, ordersWanted = null, isGuideDone = false, isNew = false, isReplay = false, mission }: Props) {
  const { customerId, conversation, approvals, awaitingReply, orders, runs } = stage;
  const pending = approvals.filter(({ status }) => status === "pending");
  const othersAwaiting = awaitingReply.filter((customer) => customer.customerId !== customerId);
  const missionRun = runs.find(({ trigger, finishedAt }) => trigger === "owner_mission" && !finishedAt);
  // Selama run-nya menunggu, yang tampil kartunya, bukan kabarnya.
  const news = newsworthy(stage);
  const { run, activity } = news;
  const hasNews = activity === "working" || activity === "stopping" || activity === "stuck" || (run !== undefined && run.status !== "waiting_approval");
  const isTakenOver = conversation?.isTakenOver === true;
  // Balasan yang sedang ditulis, menurut percakapannya. Tidak hilang saat pelanggan lain dibuka.
  const [replies, setReplies] = useState<Record<string, string>>({});

  // Kartu yang baru saja diputuskan di layar ini. Tidak lagi baru begitu pelanggan lain dibuka atau misi baru dimulai, jadi capnya
  // tidak menghantam dua kali, dan rencana misinya tampil di atasnya.
  const [freshId, setFreshId] = useState<string | null>(null);
  const [opened, setOpened] = useState({ customerId, missionId: missionRun?.id });
  if (opened.customerId !== customerId || (missionRun && opened.missionId !== missionRun.id)) {
    setOpened({ customerId, missionId: missionRun?.id ?? opened.missionId });
    setFreshId(null);
  }
  const decided = approvals.filter(({ status }) => status !== "pending");
  const stamped = decided.find((approval) => approval.id === freshId || isAboutOpened(approval, stage));
  const earlier = decided.filter((approval) => approval !== stamped);
  const isFresh = stamped !== undefined && stamped.id === freshId;
  const isStampFirst = isFresh || stamped?.customerId === null; // Capnya jatuh di tempat kartunya tadi, juga selama misinya berjalan.
  const stampedCard = stamped && (
    <DecidedCard key={stamped.id} approval={stamped} ownerName={ownerName} isFresh={isFresh} results={resultsOf(stamped, runs)} onOpenChat={hasReplied(stamped, runs) ? onOpenChat : undefined} />
  );
  // Kartu yang menunggu dan cap yang baru jatuh memakai seluruh mejanya: di laptop yang pendek kotak perintahnya hilang dulu, di
  // ponsel ia menunggu di bawah pesanannya.
  // Selama misinya berjalan kotak itu juga belum bisa dipakai, jadi tempatnya untuk rencananya.
  const isDeciding = pending.length > 0 || missionRun !== undefined || (isFresh && (activity === "working" || activity === "stopping"));
  const isBoxLast = pending.length > 0 || missionRun !== undefined || isFresh;
  async function decide(approvalId: string, decision: OwnerDecision) {
    const refusal = await act(`approvals/${approvalId}/decide`, { decision });
    if (refusal === null) setFreshId(approvalId);
    return refusal;
  }

  const aboveOrders = useRef<HTMLDivElement>(null);
  useSteady(aboveOrders);
  const firstPendingId = pending[0]?.id;
  // Kartu yang dicap punya id yang sama dengan yang tadi menunggu, jadi keduanya dibedakan.
  useWholeCard(aboveOrders, firstPendingId || isTakenOver || freshId || missionRun ? `${firstPendingId} ${isTakenOver} ${freshId} ${opened.missionId}` : null);

  // Menunggu sampai pesanannya terbaca, dan hanya sekali: berpindah pelanggan sesudahnya tidak ikut menggeser panelnya.
  // Judulnya ke puncak panel, atau lebih jauh bila tombol alat demonya belum terlihat: itulah yang disuruh tekan Panduan. Yang
  // digulung hanya panel ini. scrollIntoView ikut menggulung halamannya. Tanpa tagihan tidak ada yang bisa ditunjukkan.
  const ordersTitle = useRef<HTMLHeadingElement>(null);
  const missionBox = useRef<HTMLDivElement>(null);
  const shown = useRef(ordersWanted);
  const canShow = hasBill(orders);
  useEffect(() => {
    if (ordersWanted === shown.current || isLoading) return;
    shown.current = ordersWanted;
    const { current: title } = ordersTitle;
    if (!title || !canShow) return;
    title.focus({ preventScroll: true });
    const board = scrollerOf(title), edge = board.getBoundingClientRect();
    const floor = Math.min(edge.bottom, missionBox.current?.getBoundingClientRect().top ?? edge.bottom); // Di ponsel kotaknya menempel di dasar.
    const tools = title.nextElementSibling?.querySelector("[role=group]")?.getBoundingClientRect();
    board.scrollBy({ top: Math.max(title.getBoundingClientRect().top - edge.top - 12, tools ? tools.bottom - floor + 12 : 0) });
  }, [ordersWanted, isLoading, canShow]);

  return (
    <section aria-label="Meja pemilik" className="@container flex h-full flex-col max-lg:panel-gulung max-lg:overflow-x-hidden">
      <DeskHead key={customerId} conversation={conversation} customerName={customerName} act={act} />
      {/* Tombol kartunya menempel di dasar panel, jadi jarak bawah panelnya ikut ditutup. Jarak sampingnya untuk bayangan
          kertas dan garis fokus, yang terpotong di tepi panel. */}
      <div id="meja-pemilik" className="px-3.5 pb-4 [--dasar-lekat:0px] lg:panel-gulung lg:-mx-1.5 lg:min-h-0 lg:flex-1 lg:overflow-x-hidden lg:px-1.5 lg:[--dasar-lekat:-1rem]" tabIndex={0} role="group" aria-label="Keputusan, kabar, dan pesanan">
        <div ref={aboveOrders} data-meja>
          <RestuSays {...speechOf({ stage, news, customerName, isLoading, freshId, isGuideDone })} stage={stage} run={run} customerName={customerName} isLoading={isLoading} isBrief={pending.length > 0 || isFresh} />
          <div className="grid grid-cols-1 gap-4">
            {pending.map((approval) => (
              <PendingCard
                key={approval.id}
                approval={approval}
                isFirst={approval.id === firstPendingId}
                onDecide={(decision) => decide(approval.id, decision)}
                source={<ChatButton {...approval} openedId={customerId} onOpen={onOpenChat} />}
              />
            ))}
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
            {othersAwaiting.length > 0 && <AwaitingSlips customers={othersAwaiting} onOpen={onOpenChat} />}
            {isStampFirst && stampedCard}
            {missionRun && <MissionOrder {...missionRun} />}
            {!isStampFirst && stampedCard}
            <div aria-live="polite" className="empty:hidden">
              {hasNews && <News key={customerId} run={run} activity={activity} chat={stage.chat} customerName={customerName} onRetry={() => act(`conversations/${conversation?.id}/retry`)} />}
              {hasNews && run?.status === "failed" && <TourLink />}
              {!hasNews && !isTakenOver && pending.length === 0 && !stamped && (isLoading ? <p className="font-semibold">Membuka data pelanggan…</p> : isNew ? <HowToPlay /> : <Calm isPaused={stage.agent.isPaused} />)}
            </div>
            {earlier.length > 0 && <EarlierDecisions approvals={earlier} />}
          </div>
        </div>

        {!isNew && (
          <>
            <h3 ref={ordersTitle} tabIndex={-1} className="mt-7 text-lg font-extrabold">
              Pesanan {customerName}
            </h3>
            {orders.length === 0 ? (
              <p className="mt-1 font-semibold">{isLoading ? "Membuka pesanan…" : "Belum pernah memesan."}</p>
            ) : (
              <ul className="mt-2.5 grid grid-cols-1 gap-4">
                {orders.map((order) => (
                  <OrderCard key={order.code} order={order} isWorking={activity === "working"} act={act} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      {!isNew && (
        <div ref={missionBox} className={`shrink-0 pt-2 max-lg:mt-auto max-lg:px-3.5 max-lg:pb-2.5 ${isBoxLast ? "" : "max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:bg-meja"} ${isDeciding && mission.text === "" ? "lg:[@media(max-height:46rem)]:hidden" : ""} ${isReplay && mission.text === "" ? "max-lg:hidden lg:[@media(max-height:46rem)]:hidden" : ""}`}>
          <MissionBox {...mission} isSlim isBusy={stage.isMissionActive} onSend={(text) => act("missions", { text })} />
        </div>
      )}
    </section>
  );
}

// Cap besarnya untuk yang sedang dibuka: keputusan soal pelanggan ini, atau soal misi yang terakhir dikerjakan.
const isAboutOpened = (approval: CardApproval, { customerId, runs }: StageView) =>
  approval.customerId ? approval.customerId === customerId : eventsAfter(approval, runs.slice(0, 1)) !== undefined;

const Calm = ({ isPaused }: { isPaused: boolean }) => (
  <div className="flex flex-col items-center py-3 text-center">
    <CalmDesk className="h-28 max-w-full" />
    <p className="mt-4 text-lg leading-snug font-extrabold">
      Belum ada yang perlu kamu putuskan. <br />
      {isPaused ? "Restu sedang dijeda." : "Restu sedang berjaga."}
    </p>
    <p className="mt-1.5 max-w-sm font-semibold">Diskon besar, refund, dan hal lain di luar batasmu ditanyakan di sini dulu.</p>
  </div>
);

// Hanya untuk percakapan yang belum terbuka. Kartu dari misi tidak punya percakapan.
function ChatButton({ customerId, customerName, openedId, onOpen }: CardApproval & { openedId: string; onOpen: (customerId: string) => void }) {
  if (!customerId || customerId === openedId) return null;
  return (
    <button type="button" onClick={() => onOpen(customerId)} className="min-h-11 scroll-mb-61 cursor-pointer text-sm font-bold underline underline-offset-4">
      Buka percakapan {customerName}
    </button>
  );
}
