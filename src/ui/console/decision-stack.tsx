"use client";

import { useRef, useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ConsoleCard, Decision } from "@/agent/console/decisions";
import { DecidedCard } from "@/ui/stage/decided-card";
import { PendingCard } from "@/ui/stage/pending-card";
import { DecisionHistory } from "./decision-history";
import { TextLink } from "./link";
import { useOwnerAct } from "./use-owner-act";

type Props = {
  cards: ConsoleCard[];
  ownerName: string;
  customerId: string; // Untuk rute tombolnya, lihat useOwnerAct.
  limit?: number;
  isAtOrigin?: boolean; // Di halaman percakapan atau misi asal kartunya, jadi jalan ke sana tidak perlu lagi.
  history?: Decision[]; // Keputusan sebelumnya di tempat yang sama.
  children: React.ReactNode; // Yang tampil bila tidak ada yang menunggu.
};

// Kartu Restu yang menunggu, dari yang paling cepat habis waktunya. Kartu yang baru diputuskan berganti menjadi kartu yang
// sudah dicap, di atas kartu berikutnya.
export function DecisionStack({ cards, ownerName, customerId, limit = Infinity, isAtOrigin = false, history = [], children }: Props) {
  const act = useOwnerAct(customerId);
  const [freshId, setFreshId] = useState<string | null>(null);
  const decidedHeading = useRef<HTMLHeadingElement>(null);
  const pending = cards.filter(({ status }) => status === "pending");
  const fresh = cards.find(({ id, status }) => id === freshId && status !== "pending");
  const earlier = history.filter(({ id }) => id !== fresh?.id);

  // Tombol yang ditekan hilang bersama kartunya, jadi fokusnya dipindahkan ke kartu yang sudah dicap.
  async function decide(approvalId: string, decision: OwnerDecision) {
    setFreshId(approvalId);
    const refusal = await act(`approvals/${approvalId}/decide`, { decision }, approvalId);
    if (refusal === null) requestAnimationFrame(() => decidedHeading.current?.focus());
    return refusal;
  }

  return (
    <>
      {fresh && <DecidedCard key={fresh.id} approval={fresh} ownerName={ownerName} isFresh headingRef={decidedHeading} />}
      {pending.length === 0 && !fresh && children}
      <div className="mt-3 grid grid-cols-1 gap-3 empty:hidden">
        {pending.slice(0, limit).map((card, index) => (
          <PendingCard
            key={card.id}
            approval={card}
            isFirst={index === 0}
            onDecide={(decision) => decide(card.id, decision)}
            source={isAtOrigin ? null : <Origin {...card} />}
          />
        ))}
      </div>
      {pending.length > limit && <TextLink href="/restu">Lihat {pending.length - limit} lainnya di Kotak Restu</TextLink>}
      {earlier.length > 0 && <DecisionHistory decisions={earlier} ownerName={ownerName} isAtOrigin={isAtOrigin} />}
    </>
  );
}

const Origin = ({ conversationId, customerName }: ConsoleCard) =>
  conversationId ? <TextLink href={`/percakapan/${conversationId}`}>{`Buka percakapan ${customerName}`}</TextLink> : <TextLink href="/misi">Buka misinya</TextLink>;
