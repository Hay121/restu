import type { Metadata } from "next";
import { listRuns } from "@/agent/trace/runs";
import { TextLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { RunList } from "@/ui/console/run-list";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Jejak" };

// Daftar pekerjaan agen (PRD §7.5 S7).
export default async function TracesPage() {
  const now = new Date();
  const opened = await readPage(listRuns);
  if (!opened) return <NoStore />;
  const { content: runs } = opened;
  return (
    <Page title="Jejak" note={<p className="mt-1 max-w-xl text-tinta-2">Semua yang dikerjakan Restu, lengkap dengan alasan dan aturan yang dipakainya.</p>}>
      {runs.length > 0 ? (
        <div className="max-w-3xl">
          <RunList runs={runs} now={now} />
        </div>
      ) : (
        <EmptyState text="Belum ada yang dikerjakan. Jejak pertama tercatat begitu Restu menjawab pesan pelanggan.">
          <TextLink href="/demo">Kirim pesan sebagai pelanggan</TextLink>
        </EmptyState>
      )}
    </Page>
  );
}
