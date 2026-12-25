import { Download } from "lucide-react";
import type { Metadata } from "next";
import { ROWS_PER_FILE } from "@/domain/audit/export";
import { auditAddress, readAuditQuery } from "@/domain/audit/filter";
import { listAudit, listAuditActions } from "@/domain/audit/list";
import { AuditCheck } from "@/ui/console/audit-check";
import { AuditFilter } from "@/ui/console/audit-filter";
import { AuditTable } from "@/ui/console/audit-table";
import { TextLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Audit" };

const count = new Intl.NumberFormat("id-ID");

// Catatan audit (PRD §7.5 S11). Saringan dan halamannya ada di alamat.
export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const query = readAuditQuery(await searchParams);
  const opened = await readPage(async (tx) => ({ ...(await listAudit(tx, query)), actions: await listAuditActions(tx, query.action) }));
  if (!opened) return <NoStore />;

  const { total, entries, older, actions } = opened.content;
  const newest = { ...query, before: null };
  const isFiltered = auditAddress("/audit", newest) !== "/audit";
  return (
    <Page title="Audit" note={<p className="mt-1 text-tinta-2">Semua yang terjadi di tokomu dan siapa pelakunya. Catatan di sini tidak bisa diubah atau dihapus, juga olehmu.</p>}>
      <AuditCheck />
      <AuditFilter query={query} actions={actions} />
      {entries.length > 0 ? (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4">
            <p className="text-tinta-2">
              {count.format(total)} catatan{isFiltered && " cocok dengan saringannya"}
            </p>
            {/* Bukan ConsoleLink, karena tujuannya berkas. */}
            <a href={auditAddress("/api/audit/export", newest)} className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4">
              <Download size={20} strokeWidth={1.75} aria-hidden /> {total > ROWS_PER_FILE ? `Unduh ${count.format(ROWS_PER_FILE)} catatan terbaru (CSV)` : "Unduh CSV"}
            </a>
          </div>
          <AuditTable entries={entries} />
          <div className="mt-3 flex flex-wrap justify-between gap-x-4">
            {query.before !== null && <TextLink href={auditAddress("/audit", newest)}>Kembali ke yang terbaru</TextLink>}
            {older !== null && <TextLink href={auditAddress("/audit", { ...query, before: older })}>Catatan yang lebih lama</TextLink>}
          </div>
        </>
      ) : (
        <EmptyState text={isFiltered ? "Tidak ada catatan yang cocok dengan saringan ini." : "Belum ada catatan. Semua yang dikerjakan Restu, kamu, dan pelangganmu akan tertulis di sini."} />
      )}
    </Page>
  );
}
