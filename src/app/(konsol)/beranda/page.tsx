import type { Metadata } from "next";
import { listCards } from "@/agent/console/decisions";
import { readImpact } from "@/agent/console/impact";
import { listConversations } from "@/agent/runtime/conversations";
import { listActiveRuns } from "@/agent/trace/runs";
import type { Tx } from "@/db/tenant";
import { listActivity } from "@/domain/audit/latest";
import { MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { listStoreOrders } from "@/domain/orders/list";
import { readToday } from "@/domain/store/today";
import { formatRupiah } from "@/lib/money";
import { QuietChat } from "@/ui/art/scenes";
import { ActivityList } from "@/ui/console/activity-list";
import { Board } from "@/ui/console/board";
import { DecisionDeck } from "@/ui/console/decision-deck";
import { Greeting } from "@/ui/console/greeting";
import { ImpactNote } from "@/ui/console/impact-note";
import { ConsoleLink, TextLink } from "@/ui/console/link";
import { Section } from "@/ui/console/page";
import { TodayNote } from "@/ui/console/today-note";
import { HeldList, needsOwner, WorkingList } from "@/ui/console/working-list";
import { Fold } from "@/ui/fold";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Beranda" };

const CARDS_SHOWN = 3;
const [{ text: BILLING_COMMAND }] = MISSION_TEMPLATES;

// Beranda (PRD §7.5 S2). Sapaannya menjawab tiga hal yang dicari pemilik setiap kali membukanya: ada yang perlu diputuskan
// atau tidak, berapa uang hari ini, dan siapa yang harus dibalas. Sesudah itu kartunya, lalu rinciannya. Aktivitasnya
// dilipat, karena yang mencari rincian kejadian membuka Jejak.
export default async function HomePage() {
  const opened = await readPage(readHome);
  if (!opened) return <NoStore />;
  const { store, agent, content } = opened;
  const { now, cards, held, runs, today, parcels, impact, activity } = content;
  const pending = cards.filter(({ status }) => status === "pending");
  const awaiting = held.filter(needsOwner);
  const [firstAwaiting] = awaiting;
  const inHand = held.length - awaiting.length;
  return (
    <main id="isi" tabIndex={-1} className="@container w-full max-w-[80rem] px-4 pt-2 pb-14 outline-none sm:px-5 lg:px-9 lg:pt-3">
      <Greeting
        ownerName={store.ownerName}
        pendingIds={pending.map(({ id }) => id)}
        awaiting={awaiting.length}
        decidedIds={cards.filter(({ status }) => status === "approved" || status === "edited_approved" || status === "rejected").map(({ id }) => id)}
        isPaused={agent.isPaused}
      >
        <p>
          {/* Di ponsel, selama ada kartu, omzetnya cukup di nota Hari ini, supaya tombol kartunya terlihat tanpa menggulung. */}
          <span className={pending.length > 0 ? "max-sm:hidden" : ""}>
            Omzet hari ini <strong className="font-extrabold">{formatRupiah(today.incomeIdr)}</strong>.{" "}
          </span>
          {pending.length > 0 && awaiting.length > 0 && `${awaiting.length} pelanggan juga menunggumu.`}
        </p>
        {pending.length > 0 || agent.isPaused ? null : firstAwaiting ? (
          <ConsoleLink href={`/percakapan/${firstAwaiting.id}`} className="tombol tombol-kecil mt-3">
            {firstAwaiting.isTakenOver && firstAwaiting.unanswered.length > 0 ? "Balas" : "Buka percakapan"} {firstAwaiting.customerName}
          </ConsoleLink>
        ) : (
          <ConsoleLink href="/demo" className="tombol tombol-kecil mt-3">
            Coba minta diskon sebagai pelanggan
          </ConsoleLink>
        )}
      </Greeting>

      {/* Di layar sempit semuanya satu kolom, dengan urutan order-*: pelanggan yang menunggu didahulukan. Di layar lebar, kartu yang kurang dari satu baris disusul
          rinciannya di baris yang sama, dan dampaknya mengisi sisa kolom terakhirnya. */}
      <Board>
        <h2 className="sr-only">Perlu restu</h2>
        <DecisionDeck cards={cards} ownerName={store.ownerName} customerId={store.customerId} limit={CARDS_SHOWN} />
        <div className={COLUMN}>
          <Section title="Hari ini" order={awaiting.length > 0 ? "order-2" : "order-1"}>
            <TodayNote today={today} parcels={parcels} now={now} storeSlug={store.slug} billingCommand={BILLING_COMMAND} />
          </Section>
          {runs.length > 0 && (
            <Section title="Sedang dikerjakan Restu" order="order-3">
              <WorkingList runs={runs} now={now} />
            </Section>
          )}
        </div>
        <Section title="Perlu kamu balas" order={`${awaiting.length > 0 ? "order-1" : "order-2"} @2xl:order-none`}>
          {awaiting.length > 0 ? <HeldList chats={awaiting} /> : <NobodyWaiting />}
          {inHand > 0 && <TextLink href="/percakapan">{`${inHand} percakapan masih kamu pegang`}</TextLink>}
        </Section>
        <Section title="Dampak Restu" order="order-4 @2xl:order-none @2xl:col-span-2 @4xl:col-span-1 @4xl:peer-data-[sisa=1]/deck:col-span-3 @4xl:peer-data-[sisa=2]/deck:col-span-2">
          <ImpactNote impact={impact} />
        </Section>
      </Board>
      <Fold title="Aktivitas terbaru" className="mt-6">
        <ActivityList rows={activity} now={now} />
      </Fold>
    </main>
  );
}

const COLUMN = "contents @2xl:grid @2xl:grid-cols-1 @2xl:content-start @2xl:gap-9";

const NobodyWaiting = () => (
  <div className="mt-3 flex items-center gap-4">
    <QuietChat className="h-16 shrink-0" />
    <p>Tidak ada pelanggan yang menunggu balasanmu.</p>
  </div>
);

async function readHome(tx: Tx) {
  const now = new Date();
  const chats = await listConversations(tx, now.getTime());
  return {
    now,
    cards: await listCards(tx, now),
    held: chats.filter(({ isTakenOver, isOnHold, activity }) => isTakenOver || isOnHold || activity === "stuck"),
    runs: await listActiveRuns(tx),
    today: await readToday(tx, now),
    parcels: [...(await listStoreOrders(tx, "paid")), ...(await listStoreOrders(tx, "processing"))],
    impact: await readImpact(tx, now),
    activity: await listActivity(tx),
  };
}
