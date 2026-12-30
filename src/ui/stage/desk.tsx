"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { StageView } from "@/agent/trace/stage";
import { MissionBox } from "@/ui/mission-box";
import type { Zone } from "@/ui/ruler";
import { countFailed } from "@/ui/trace/plan";
import { refusedIn } from "@/ui/trace/refused";
import { TourLink } from "@/ui/tour/tour-link";
import type { Act } from "@/ui/use-action";
import { AwaitingSlips } from "./awaiting-slips";
import { isHandedOver } from "./caption";
import type { CardApproval } from "./card-frame";
import { DecidedCard } from "./decided-card";
import { DeskHead } from "./desk-head";
import { LimitNote } from "./limit-note";
import { News } from "./news";
import { OrderNotes } from "./order-notes";
import { PendingCard } from "./pending-card";
import { ReplyCard } from "./reply-card";
import { eventsAfter, hasReplied, resultsOf } from "./results";
import { useWholeCard } from "./scroller";
import { newsworthy } from "./speech";
import type { Decide } from "./use-decision";
import { useSteady } from "./use-steady";

type Props = {
  stage: StageView;
  ownerName: string;
  customerName: string;
  isLoading: boolean;
  freshId: string | null; // Kartu yang baru saja diputuskan di layar ini.
  decide: Decide;
  act: Act;
  onOpenChat: (customerId: string) => void;
  limit?: Zone[]; // Batas diskon tokonya, selama mejanya kosong.
  command?: { text: string; onText: (text: string) => void; onSent: () => void; sendRef: RefObject<HTMLButtonElement | null> }; // Kotak perintah, bila diminta.
};

// Sisi pemilik di Panggung: yang harus ia putuskan, dan selebihnya cukup satu kalimat. Yang sedang dikerjakan diceritakan Restu di
// kolomnya sendiri, jadi di sini hanya disebut bila ada yang berhenti atau ditolak.
export function Desk({ stage, ownerName, customerName, isLoading, freshId, decide, act, onOpenChat, limit, command }: Props) {
  const { customerId, conversation, approvals, awaitingReply, orders, runs } = stage;
  const pending = approvals.filter(({ status }) => status === "pending");
  const othersAwaiting = awaitingReply.filter((customer) => customer.customerId !== customerId);
  const news = newsworthy(stage);
  const isTakenOver = conversation?.isTakenOver === true;
  // Balasan yang sedang ditulis, menurut percakapannya. Tidak hilang saat pelanggan lain dibuka.
  const [replies, setReplies] = useState<Record<string, string>>({});

  const firstPendingId = pending[0]?.id;
  const stamped = firstPendingId ? undefined : approvals.find((approval) => approval.id === freshId || isAboutOpened(approval, stage));
  const stampedOrder = orders.find(({ code }) => stamped?.card.title.includes(code))?.code;
  const hasNews = !firstPendingId && isAlarming(news, stage.agent.isPaused);
  const isCalm = !firstPendingId && !stamped && !hasNews && !isTakenOver && !command && othersAwaiting.length === 0;

  // Kotak perintahnya hilang bersama fokusnya begitu terkirim, jadi fokusnya pindah ke mejanya.
  const isCommanding = command !== undefined;
  useEffect(() => {
    if (isCommanding) return () => void requestAnimationFrame(() => document.activeElement === document.body && document.getElementById("meja-pemilik")?.focus({ preventScroll: true }));
  }, [isCommanding]);

  async function sendCommand(text: string) {
    const refusal = await act("missions", { text });
    if (refusal === null) command?.onSent();
    return refusal;
  }

  const aboveOrders = useRef<HTMLDivElement>(null);
  useSteady(aboveOrders);
  // Kartu yang dicap punya id yang sama dengan yang tadi menunggu, jadi keduanya dibedakan.
  useWholeCard(aboveOrders, firstPendingId || isTakenOver || freshId ? `${firstPendingId} ${isTakenOver} ${freshId}` : null);

  return (
    <section aria-label="Kamu, pemilik toko" className="@container flex h-full flex-col max-lg:panel-gulung max-lg:overflow-x-hidden">
      <DeskHead key={customerId} conversation={conversation} customerName={customerName} act={act} />
      {/* Tombol kartunya menempel di dasar panel, jadi jarak bawah panelnya ikut ditutup. Jarak sampingnya untuk bayangan
          kertas dan garis fokus, yang terpotong di tepi panel. */}
      <div id="meja-pemilik" className="px-3.5 pb-4 [--dasar-lekat:0px] lg:panel-gulung lg:-mx-1.5 lg:min-h-0 lg:flex-1 lg:overflow-x-hidden lg:px-1.5 lg:[--dasar-lekat:-1rem]" tabIndex={0} role="group" aria-label="Keputusan dan pesanan">
        <div ref={aboveOrders} data-meja className="grid grid-cols-1 gap-4">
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
          {command && <MissionBox {...command} isBusy={stage.isMissionActive} onSend={sendCommand} />}
          {othersAwaiting.length > 0 && <AwaitingSlips customers={othersAwaiting} onOpen={onOpenChat} />}
          {stamped && (
            <DecidedCard key={stamped.id} approval={stamped} ownerName={ownerName} isFresh={stamped.id === freshId} results={resultsOf(stamped, runs)} onOpenChat={hasReplied(stamped, runs) ? onOpenChat : undefined} />
          )}
          <div aria-live="polite" className="empty:hidden">
            {hasNews && <News key={customerId} {...news} chat={stage.chat} customerName={customerName} onRetry={() => act(`conversations/${conversation?.id}/retry`)} />}
            {hasNews && news.run?.status === "failed" && <TourLink />}
            {isCalm && <p className="pt-1 text-lg leading-snug font-bold">{isLoading ? "Membuka data pelanggan…" : calmLine(news)}</p>}
          </div>
        </div>
        {/* Pesanan yang sedang ditanyakan atau baru dicap sudah tertulis di kartunya. */}
        {!firstPendingId && (
          <OrderNotes
            key={`${customerId}-${isLoading}`}
            orders={stamped ? orders.filter(({ status }) => status !== "awaiting_payment") : orders}
            customerName={customerName}
            isWorking={stage.activity === "working"}
            act={act}
            focus={stampedOrder}
          >
            {isCalm && !isLoading && limit && <LimitNote zones={limit} />}
          </OrderNotes>
        )}
      </div>
    </section>
  );
}

type News = ReturnType<typeof newsworthy>;

// Yang berhenti sebelum selesai, dan permintaan pelanggan yang ditolak aturan. Percakapan yang diserahkan sudah punya kartu
// balasannya sendiri. Yang berhenti karena dijeda bukan kabar bagi yang menekan Jeda.
function isAlarming({ run, activity }: News, isPaused: boolean): boolean {
  if (activity === "stuck") return true;
  if (!run || activity === "stopping") return false;
  if (run.status === "failed" || run.status === "cancelled") return !isPaused;
  return run.trigger === "customer_message" && refusedIn(run.events.filter((event) => event.kind === "tool")) !== undefined;
}

// Yang sedang berjalan belum tentu selesai sendiri, jadi disebut di mana kartunya nanti muncul.
function calmLine({ run, activity }: News): string {
  if (activity === "working") return "Restu sedang mengerjakannya. Kalau butuh izinmu, kartunya muncul di sini.";
  return activity === "idle" && run && isOnItsOwn(run) ? "Beres tanpa kamu turun tangan." : "Belum ada yang perlu kamu putuskan.";
}

// Selesai seluruhnya oleh Restu: bukan perintah pemilik, tanpa kartu, dan tanpa percakapan yang diserahkan.
function isOnItsOwn({ status, trigger, events, plan }: NonNullable<News["run"]>): boolean {
  const calls = events.filter((event) => event.kind === "tool");
  return status === "completed" && trigger !== "owner_mission" && countFailed(plan) === 0 && !isHandedOver(calls) && !calls.some(({ approval }) => approval);
}

// Capnya untuk yang sedang dibuka: keputusan soal pelanggan ini, atau soal misi yang terakhir dikerjakan.
const isAboutOpened = (approval: CardApproval, { customerId, runs }: StageView) =>
  approval.customerId ? approval.customerId === customerId : eventsAfter(approval, runs.slice(0, 1)) !== undefined;

// Hanya untuk percakapan yang belum terbuka. Kartu dari misi tidak punya percakapan.
function ChatButton({ customerId, customerName, openedId, onOpen }: CardApproval & { openedId: string; onOpen: (customerId: string) => void }) {
  if (!customerId || customerId === openedId) return null;
  return (
    <button type="button" onClick={() => onOpen(customerId)} className="min-h-11 scroll-mb-61 cursor-pointer text-sm font-bold underline underline-offset-4">
      Buka percakapan {customerName}
    </button>
  );
}
