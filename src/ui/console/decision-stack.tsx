"use client";

import { useRef, useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ConsoleCard } from "@/agent/console/decisions";
import { ApprovalCard } from "@/ui/stage/approval-card";
import { DecidedCard } from "@/ui/stage/decided-card";
import { QuestionCard } from "@/ui/stage/question-card";
import { TextLink } from "./link";
import { useOwnerAct } from "./use-owner-act";

type Props = {
  cards: ConsoleCard[];
  ownerName: string;
  customerId: string; // Untuk rute tombolnya, lihat useOwnerAct.
  limit?: number;
  openedConversationId?: string;
  children: React.ReactNode; // Yang tampil bila tidak ada yang menunggu.
};

// Kartu Restu yang menunggu, dari yang paling cepat habis waktunya. Kartu yang baru diputuskan berganti menjadi kartu yang
// sudah dicap, di atas kartu berikutnya.
export function DecisionStack({ cards, ownerName, customerId, limit = Infinity, openedConversationId, children }: Props) {
  const act = useOwnerAct(customerId);
  const [freshId, setFreshId] = useState<string | null>(null);
  const decidedHeading = useRef<HTMLHeadingElement>(null);
  const pending = cards.filter(({ status }) => status === "pending");
  const fresh = cards.find(({ id, status }) => id === freshId && status !== "pending");

  // Tombol yang ditekan hilang bersama kartunya, jadi fokusnya dipindahkan ke kartu yang sudah dicap.
  async function decide(approvalId: string, decision: OwnerDecision) {
    setFreshId(approvalId);
    const refusal = await act(`approvals/${approvalId}/decide`, { decision });
    if (refusal === null) requestAnimationFrame(() => decidedHeading.current?.focus());
    return refusal;
  }

  return (
    <>
      {fresh && <DecidedCard key={fresh.id} approval={fresh} ownerName={ownerName} isFresh headingRef={decidedHeading} />}
      {pending.length === 0 && !fresh && children}
      <div className="mt-3 grid grid-cols-1 gap-3 empty:hidden">
        {pending.slice(0, limit).map((card, index) => {
          const Card = card.isQuestion ? QuestionCard : ApprovalCard;
          return (
            <Card key={card.id} approval={card} isFirst={index === 0} onDecide={(decision) => decide(card.id, decision)} source={originOf(card, openedConversationId)} />
          );
        })}
      </div>
      {pending.length > limit && <TextLink href="/restu">Lihat {pending.length - limit} lainnya di Kotak Restu</TextLink>}
    </>
  );
}

function originOf({ conversationId, customerName }: ConsoleCard, openedConversationId: string | undefined) {
  if (!conversationId) return <TextLink href="/misi">Buka misinya</TextLink>;
  return conversationId === openedConversationId ? null : <TextLink href={`/percakapan/${conversationId}`}>{`Buka percakapan ${customerName}`}</TextLink>;
}
