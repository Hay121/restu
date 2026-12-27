import type { Metadata } from "next";
import { listRuns, type RunRow } from "@/agent/trace/runs";
import { BlankNote } from "@/ui/art/scenes";
import { ConsoleLink, TextLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { groupOf, isUnaided, RUN_GROUPS } from "@/ui/console/run-groups";
import { RunList } from "@/ui/console/run-list";
import { Tabs } from "@/ui/console/tabs";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Jejak" };

// Daftar pekerjaan agen (PRD §7.5 S7), dengan saringan menurut siapa yang ikut menentukan hasilnya.
export default async function TracesPage({ searchParams }: PageProps<"/jejak">) {
  const asked = groupOf((await searchParams).saring);
  const now = new Date();
  const opened = await readPage(listRuns);
  if (!opened) return <NoStore />;
  const { content: runs } = opened;
  const shown = asked ? runs.filter(asked.holds) : runs;
  if (runs.length === 0) return <NothingYet />;
  return (
    <Page title="Jejak" note={<Summary runs={runs} />}>
      <Tabs
        label="Saring Jejak"
        tabs={[
          { href: "/jejak", label: `Semua ${runs.length}`, isCurrent: !asked },
          ...RUN_GROUPS.map((group) => ({ group, total: runs.filter(group.holds).length }))
            .filter(({ group, total }) => total > 0 || group === asked)
            .map(({ group, total }) => ({ href: `/jejak?saring=${group.key}`, label: `${group.tab} ${total}`, isCurrent: group === asked })),
        ]}
      />
      {shown.length > 0 ? (
        <RunList runs={shown} now={now} />
      ) : (
        <EmptyState text={asked!.empty} scene={BlankNote}>
          <TextLink href="/jejak">Lihat semua pekerjaan</TextLink>
        </EmptyState>
      )}
    </Page>
  );
}

function Summary({ runs }: { runs: RunRow[] }) {
  const unaided = runs.filter(isUnaided).length;
  return (
    <p>
      Semua yang dikerjakan Restu beserta alasannya. {unaided > 0 && <strong>{unaided === runs.length ? "Semuanya" : `${unaided} dari ${runs.length}`} selesai tanpa menyita waktumu.</strong>}
    </p>
  );
}

const NothingYet = () => (
  <Page title="Jejak">
    <EmptyState text="Belum ada yang dikerjakan. Jejak pertama tercatat begitu Restu menjawab pesan pelanggan." scene={BlankNote}>
      <ConsoleLink href="/demo" className="tombol">
        Kirim pesan sebagai pelanggan
      </ConsoleLink>
    </EmptyState>
  </Page>
);
