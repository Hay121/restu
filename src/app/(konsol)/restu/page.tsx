import type { Metadata } from "next";
import { listCards, listHistory, type HistoryTab } from "@/agent/console/decisions";
import type { Tx } from "@/db/tenant";
import { DecisionHistory } from "@/ui/console/decision-history";
import { Board } from "@/ui/console/board";
import { DecisionDeck } from "@/ui/console/decision-deck";
import { EmptyState, Page } from "@/ui/console/page";
import { NothingToDecide } from "@/ui/console/nothing-to-decide";
import { Tabs } from "@/ui/console/tabs";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Kotak Restu" };

const EMPTY: Record<HistoryTab, string> = {
  diputuskan: "Belum ada keputusan. Setiap kartu yang kamu setujui atau tolak tersimpan di sini, lengkap dengan hasilnya.",
  kedaluwarsa: "Belum ada yang kedaluwarsa. Kartu yang tidak sempat kamu putuskan batal dengan aman, lalu tercatat di sini.",
};

// Kotak Restu (PRD §7.5 S3).
export default async function ApprovalsPage({ searchParams }: PageProps<"/restu">) {
  const { tab: asked } = await searchParams;
  const tab = asked === "diputuskan" || asked === "kedaluwarsa" ? asked : null;
  const opened = await readPage((tx) => readTab(tx, tab));
  if (!opened) return <NoStore />;

  const { store, agent, needsYou, content } = opened;
  return (
    <Page title="Kotak Restu">
      <Tabs
        label="Saring kartu"
        tabs={[
          { href: "/restu", label: "Menunggu", isCurrent: tab === null },
          { href: "/restu?tab=diputuskan", label: "Diputuskan", isCurrent: tab === "diputuskan" },
          { href: "/restu?tab=kedaluwarsa", label: "Kedaluwarsa", isCurrent: tab === "kedaluwarsa" },
        ]}
      />
      {content.tab === null ? (
        <Board>
          <h2 className="sr-only">Menunggu keputusanmu</h2>
          <DecisionDeck cards={content.cards} ownerName={store.ownerName} customerId={store.customerId} history={content.decisions}>
            <div className="col-span-full">
              <NothingToDecide isPaused={agent.isPaused} awaiting={needsYou.length} />
            </div>
          </DecisionDeck>
        </Board>
      ) : content.decisions.length > 0 ? (
        <>
          <h2 className="sr-only">Keputusan yang sudah lewat</h2>
          <DecisionHistory decisions={content.decisions} ownerName={store.ownerName} />
        </>
      ) : (
        <EmptyState text={EMPTY[content.tab]} />
      )}
    </Page>
  );
}

// Di bawah kartu yang menunggu juga terbaca keputusan terakhirnya.
const readTab = async (tx: Tx, tab: HistoryTab | null) => {
  const decisions = await listHistory(tx, tab ?? "diputuskan");
  return tab === null ? { tab, cards: await listCards(tx), decisions } : { tab, decisions };
};
