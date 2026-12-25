import type { Metadata } from "next";
import { listCards } from "@/agent/console/decisions";
import { readImpact } from "@/agent/console/impact";
import { listConversations } from "@/agent/runtime/conversations";
import { listActiveRuns } from "@/agent/trace/runs";
import type { Tx } from "@/db/tenant";
import { listActivity } from "@/domain/audit/latest";
import { readToday } from "@/domain/store/today";
import { ActivityList } from "@/ui/console/activity-list";
import { DecisionStack } from "@/ui/console/decision-stack";
import { ImpactNote } from "@/ui/console/impact-note";
import { NothingToDecide } from "@/ui/console/nothing-to-decide";
import { Page } from "@/ui/console/page";
import { TodayNote } from "@/ui/console/today-note";
import { HeldList, WorkingList } from "@/ui/console/working-list";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Beranda" };

const CARDS_SHOWN = 3;

// Beranda (PRD §7.5 S2). Urutannya: yang menunggu pemilik, yang dikerjakan Restu, lalu angka dan kejadian hari ini.
export default async function HomePage() {
  const opened = await readPage(readHome);
  if (!opened) return <NoStore />;
  const { store, agent, content } = opened;
  const { now, cards, held, runs, today, impact, activity } = content;
  return (
    <Page title="Beranda">
      {/* Di layar sempit kedua kolomnya melebur menjadi satu, dengan urutan PRD: hari ini, dampak, lalu aktivitas. */}
      <div className="mt-5 grid grid-cols-1 gap-8 @2xl:grid-cols-[minmax(0,1fr)_20rem] @2xl:items-start">
        <div className={COLUMN}>
          <Section title="Perlu restu">
            <DecisionStack cards={cards} ownerName={store.ownerName} customerId={store.customerId} limit={CARDS_SHOWN}>
              <NothingToDecide isPaused={agent.isPaused} />
            </DecisionStack>
          </Section>
          {held.length > 0 && (
            <Section title="Percakapan di tanganmu">
              <HeldList chats={held} />
            </Section>
          )}
          <Section title="Sedang dikerjakan Restu">
            <WorkingList runs={runs} now={now} />
          </Section>
          <Section title="Dampak Restu" order="order-2">
            <ImpactNote impact={impact} />
          </Section>
        </div>
        <div className={COLUMN}>
          <Section title="Hari ini" order="order-1">
            <div className="mt-2">
              <TodayNote today={today} now={now} />
            </div>
          </Section>
          <Section title="Aktivitas terbaru" order="order-3">
            <ActivityList rows={activity} now={now} />
          </Section>
        </div>
      </div>
    </Page>
  );
}

const COLUMN = "contents @2xl:grid @2xl:grid-cols-1 @2xl:gap-8";

const Section = ({ title, order = "", children }: { title: string; order?: string; children: React.ReactNode }) => (
  <section className={`min-w-0 ${order}`}>
    <h2 className="text-lg font-bold">{title}</h2>
    {children}
  </section>
);

async function readHome(tx: Tx) {
  const now = new Date();
  const chats = await listConversations(tx, now.getTime());
  return {
    now,
    cards: await listCards(tx, now),
    held: chats.filter(({ isTakenOver, activity }) => isTakenOver || activity === "stuck"),
    runs: await listActiveRuns(tx),
    today: await readToday(tx, now),
    impact: await readImpact(tx, now),
    activity: await listActivity(tx),
  };
}
