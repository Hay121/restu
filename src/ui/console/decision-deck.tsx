"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { ConsoleCard, Decision } from "@/agent/console/decisions";
import { DecidedCard } from "@/ui/stage/decided-card";
import { PendingCard } from "@/ui/stage/pending-card";
import { Origin } from "./card-origin";
import { DecisionHistory } from "./decision-history";
import { layOut, nextAfter } from "./lay-out";
import { TextLink } from "./link";
import { Section } from "./page";
import { useOwnerAct } from "./use-owner-act";

const READING_MS = 2200; // Capnya menghantam, lalu akibatnya sempat terbaca.
const FRESH_KEPT = 2; // Yang memutuskan cepat tetap sempat melihat cap sebelumnya jatuh.
const HISTORY_SHOWN = 6;

type Props = {
  cards: ConsoleCard[];
  ownerName: string;
  customerId: string; // Untuk rute tombolnya, lihat useOwnerAct.
  limit?: number;
  history?: Decision[]; // Arsip di bawahnya, tanpa kartu yang masih terlihat di deretannya.
  children?: ReactNode; // Yang tampil bila tidak ada kartunya.
};

// Kartu Restu yang berjajar: di ponsel digeser menyamping, satu layar satu keputusan. Di layar lebar tiap kartu mengisi satu
// kolom kisi halamannya (contents), dan data-sisa memberi tahu bagian sesudahnya berapa kolom terakhir yang terisi.
export function DecisionDeck({ cards, ownerName, customerId, limit = Infinity, history = [], children }: Props) {
  const act = useOwnerAct(customerId);
  const waiting = cards.filter(({ status }) => status === "pending");
  const [row, setRow] = useState(() => waiting.slice(0, limit).map(({ id }) => id));
  const [freshIds, setFreshIds] = useState<string[]>([]);
  const freshId = freshIds.at(-1) ?? null;
  const laid = layOut(cards, row, freshIds, limit);
  const isStamped = laid.some(({ id, status }) => id === freshId && status !== "pending");
  const deck = useNextCard(isStamped ? freshId : null, nextAfter(laid, freshId));
  const hidden = waiting.filter((card) => !laid.includes(card)).length;
  const earlier = history.filter(({ id }) => laid.every((card) => card.id !== id));

  function decide(approvalId: string, decision: OwnerDecision) {
    setRow(laid.map(({ id }) => id));
    setFreshIds((ids) => [...ids, approvalId].slice(-FRESH_KEPT));
    return act(`approvals/${approvalId}/decide`, { decision }, approvalId);
  }

  return (
    <>
      {laid.length === 0 && children}
      <ul
        ref={deck}
        role="list"
        data-sisa={laid.length % 3}
        className="peer/deck col-span-full -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-1 overflow-x-auto overflow-y-hidden px-4 pt-1 pb-3 [scrollbar-width:none] empty:hidden sm:-mx-5 sm:scroll-px-5 sm:px-5 lg:-mx-9 lg:scroll-px-9 lg:px-9 @4xl:contents"
      >
        {laid.map((card) => (
          <li key={card.id} onFocus={(event) => bringIn(event.currentTarget)} className="flex shrink-0 basis-[calc(100%-1.75rem)] snap-start only:basis-full sm:basis-88 @4xl:self-start">
            {card.status === "pending" ? (
              <PendingCard approval={card} isFirst={false} isLoose onDecide={(decision) => decide(card.id, decision)} source={<Origin {...card} />} />
            ) : (
              <DecidedCard approval={card} ownerName={ownerName} isFresh={freshIds.includes(card.id)} isLoose />
            )}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <p className="col-span-full -mt-5">
          <TextLink href="/restu">Lihat {hidden} lainnya di Kotak Restu</TextLink>
        </p>
      )}
      {earlier.length > 0 && (
        <Section
          title="Terakhir kamu putuskan"
          action={<TextLink href="/restu?tab=diputuskan">Lihat semuanya</TextLink>}
          order="col-span-full @4xl:peer-data-[sisa=1]/deck:col-span-2 @4xl:peer-data-[sisa=2]/deck:col-span-1"
        >
          <DecisionHistory decisions={earlier.slice(0, HISTORY_SHOWN)} ownerName={ownerName} />
        </Section>
      )}
    </>
  );
}

// Tab ke kartu yang baru terlihat ujungnya: deretannya digeser sampai kartunya utuh. Tanpa ini, snap mengembalikannya ke
// kartu semula. Halamannya sendiri tidak ikut digulung, supaya tombol yang sedang disentuh tidak berpindah.
function bringIn(item: Element, behavior?: ScrollBehavior) {
  const list = item.parentElement!;
  const offset = item.getBoundingClientRect().left - list.getBoundingClientRect().left;
  if (Math.abs(offset) > item.clientWidth / 2) list.scrollBy({ left: offset, behavior });
}

// Sesudah kartu stampedId dicap, kartu berikutnya digeser ke tengah layar ponsel, sekali saja. Batal begitu pemiliknya berbuat
// sesuatu, misalnya menggulung halamannya sendiri: halamannya tidak boleh ditarik kembali.
function useNextCard(stampedId: string | null, next: number) {
  const deck = useRef<HTMLUListElement>(null);
  const settledId = useRef<string | null>(null);
  useEffect(() => {
    const { current: list } = deck;
    if (!stampedId || settledId.current === stampedId || !list || next < 0 || list.scrollWidth <= list.clientWidth) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const settle = () => {
      settledId.current = stampedId;
      clearTimeout(timer);
    };
    const timer = setTimeout(() => {
      settle();
      const card = list.children[next];
      if (card) bringIn(card, "smooth");
    }, READING_MS);
    const listening = new AbortController();
    for (const act of ["pointerdown", "wheel", "keydown"]) window.addEventListener(act, settle, { passive: true, signal: listening.signal });
    return () => {
      clearTimeout(timer);
      listening.abort();
    };
  }, [stampedId, next]);
  return deck;
}
