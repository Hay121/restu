import { Download } from "lucide-react";
import type { Metadata } from "next";
import type { Tx } from "@/db/tenant";
import { ROWS_PER_FILE } from "@/domain/audit/export";
import { auditAddress, readAuditQuery, type AuditQuery } from "@/domain/audit/filter";
import { firstRecordedAt, listAudit, listAuditActions } from "@/domain/audit/list";
import { formatIsoDate, formatWib } from "@/lib/time";
import { BlankNote } from "@/ui/art/scenes";
import { AuditBook } from "@/ui/console/audit-book";
import { AuditFilter } from "@/ui/console/audit-filter";
import { ConsoleLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Audit" };

const count = new Intl.NumberFormat("id-ID");

// Catatan audit (PRD §7.5 S11). Saringan dan halamannya ada di alamat.
export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const query = readAuditQuery(await searchParams);
  const opened = await readPage((tx) => readBook(tx, query));
  if (!opened) return <NoStore />;

  const { today, total, entries, older, actions, since } = opened.content;
  const newest = { ...query, before: null };
  const isFiltered = auditAddress("/audit", newest) !== "/audit";
  return (
    <Page
      title="Audit"
      note={
        <p>
          Pesan, uang, dan keputusan di tokomu. Tidak bisa diubah atau dihapus, juga olehmu.
          <span className="max-sm:hidden">
            {" "}
            Yang ditahan aturan ada di{" "}
            <ConsoleLink href="/jejak" className="font-bold underline underline-offset-4">
              Jejak
            </ConsoleLink>
            .
          </span>
        </p>
      }
    >
      <AuditBook
        entries={entries}
        caption={`${count.format(total)} catatan${isFiltered ? " yang cocok" : ""}`}
        tools={
          <AuditFilter query={query} actions={actions} today={today}>
            {entries.length > 0 && (
              // Bukan ConsoleLink, karena tujuannya berkas.
              <a href={auditAddress("/api/audit/export", newest)} className="tombol tombol-polos tombol-kecil grow">
                <Download size={17} strokeWidth={2} aria-hidden /> {total > ROWS_PER_FILE ? `Unduh ${count.format(ROWS_PER_FILE)} catatan terbaru (CSV)` : "Unduh CSV"}
              </a>
            )}
          </AuditFilter>
        }
        empty={
          <EmptyState
            scene={BlankNote}
            isTextFirst
            text={
              isFiltered && since
                ? `Tidak ada catatan yang cocok. Catatan toko ini mulai ${formatWib(since)}.`
                : "Belum ada catatan. Semua yang dikerjakan Restu, kamu, dan pelangganmu akan tertulis di sini."
            }
          />
        }
      >
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {query.before !== null && (
            <ConsoleLink href={`${auditAddress("/audit", newest)}#catatan`} className="tombol tombol-polos grow">
              Kembali ke yang terbaru
            </ConsoleLink>
          )}
          {older !== null && (
            <ConsoleLink href={`${auditAddress("/audit", { ...query, before: older })}#catatan`} className="tombol tombol-polos grow">
              Catatan yang lebih lama
            </ConsoleLink>
          )}
        </div>
      </AuditBook>
    </Page>
  );
}

async function readBook(tx: Tx, query: AuditQuery) {
  const page = await listAudit(tx, query);
  return {
    ...page,
    today: formatIsoDate(new Date()),
    actions: await listAuditActions(tx, query.action),
    since: page.total === 0 ? await firstRecordedAt(tx) : null,
  };
}
