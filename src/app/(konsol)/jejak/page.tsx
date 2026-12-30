import type { Metadata } from "next";
import { countRuns, listRuns } from "@/agent/trace/runs";
import { BlankNote } from "@/ui/art/scenes";
import { BranchLink } from "@/ui/console/branches";
import { ConsoleLink, TextLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { groupOf, RUN_GROUPS } from "@/ui/console/run-groups";
import { RunList } from "@/ui/console/run-list";
import { Tabs } from "@/ui/console/tabs";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Jejak" };

// Daftar pekerjaan agen (PRD §7.5 S7), dengan saringan menurut siapa yang ikut menentukan hasilnya.
export default async function TracesPage({ searchParams }: PageProps<"/jejak">) {
  const asked = groupOf((await searchParams).saring);
  const opened = await readPage(async (tx) => ({ totals: await countRuns(tx), runs: await listRuns(tx, asked?.key) }));
  if (!opened) return <NoStore />;
  const { totals, runs } = opened.content;
  if (totals.all === 0) return <NothingYet />;
  const total = totals[asked?.key ?? "all"];
  return (
    <Page title="Jejak" note={<Summary {...totals} />} action={<BranchLink from="/jejak" />}>
      <Tabs
        label="Saring Jejak"
        tabs={[
          { href: "/jejak", label: "Semua", total: totals.all, isCurrent: !asked },
          ...RUN_GROUPS.filter((group) => totals[group.key] > 0 || group === asked).map((group) => ({
            href: `/jejak?saring=${group.address}`,
            label: group.tab,
            total: totals[group.key],
            isCurrent: group === asked,
          })),
        ]}
      />
      {runs.length > 0 ? (
        <RunList runs={runs} />
      ) : (
        <EmptyState text={asked!.empty} scene={BlankNote}>
          <TextLink href="/jejak">Lihat semua pekerjaan</TextLink>
        </EmptyState>
      )}
      {runs.length < total && <p className="mt-3 text-sm">{`Yang tampil ${runs.length} pekerjaan terbaru dari ${total}.`}</p>}
    </Page>
  );
}

const Summary = ({ all, unaided }: { all: number; unaided: number }) => (
  <p>
    Semua yang dikerjakan Restu beserta alasannya. {unaided > 0 && <strong>{unaided === all ? "Semuanya" : `${unaided} dari ${all}`} selesai tanpa menunggu keputusanmu.</strong>}
  </p>
);

const NothingYet = () => (
  <Page title="Jejak" action={<BranchLink from="/jejak" />}>
    <EmptyState text="Belum ada yang dikerjakan. Jejak pertama tercatat begitu Restu menjawab pesan pelanggan." scene={BlankNote}>
      <ConsoleLink href="/demo" className="tombol">
        Kirim pesan sebagai pelanggan
      </ConsoleLink>
    </EmptyState>
  </Page>
);
