import type { Metadata } from "next";
import { listCards, listHistory } from "@/agent/console/decisions";
import { listMissions } from "@/agent/console/missions";
import type { Tx } from "@/db/tenant";
import { listMissionTemplates } from "@/domain/demo/templates";
import { BlankNote } from "@/ui/art/scenes";
import { MissionDesk } from "@/ui/console/mission-desk";
import { MissionSheet } from "@/ui/console/mission-sheet";
import { EmptyState, Page } from "@/ui/console/page";
import { PastMissions } from "@/ui/console/past-missions";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Misi" };

// Misi (PRD §7.5 S6): perintah pemilik, misi terakhir dengan rencana dan keputusannya, lalu yang sebelumnya.
export default async function MissionPage() {
  const opened = await readPage(readMissions);
  if (!opened) return <NoStore />;
  const { store, content } = opened;
  const { now, templates, latest, past, cards, decisions } = content;
  return (
    <Page title="Misi" note={<p className="text-lg font-semibold">Suruh Restu seperti menyuruh karyawan. Hal penting tetap menunggu restumu.</p>}>
      <MissionDesk customerId={store.customerId} storeSlug={store.slug} templates={templates} isBusy={latest !== undefined && latest.finishedAt === null}>
        {latest ? (
          <MissionSheet key={latest.id} mission={latest} cards={cards} decisions={decisions} now={now} ownerName={store.ownerName} customerId={store.customerId} />
        ) : (
          <EmptyState scene={BlankNote} text="Belum ada misi. Rencana dan laporannya muncul di sini begitu perintah pertamamu terkirim." />
        )}
      </MissionDesk>
      {past.length > 0 && <PastMissions missions={past} now={now} />}
    </Page>
  );
}

async function readMissions(tx: Tx) {
  const now = new Date();
  const [latest, ...past] = await listMissions(tx);
  const isOfLatest = ({ runId }: { runId: string | null }) => runId === latest?.id;
  const cards = (await listCards(tx, now)).filter(isOfLatest);
  const decisions = [...(await listHistory(tx, "diputuskan")), ...(await listHistory(tx, "kedaluwarsa"))].filter(isOfLatest);
  return { now, templates: await listMissionTemplates(tx), latest, past, cards, decisions };
}
