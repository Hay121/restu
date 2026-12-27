"use client";

import { useState, type ReactNode } from "react";
import type { AuditEntry } from "@/domain/audit/entry";
import type { AuditCheck as Check } from "@/domain/audit/verify";
import { AuditCheck } from "./audit-check";
import { AuditTable } from "./audit-table";

type Props = { entries: AuditEntry[]; caption: string; tools: ReactNode; empty: ReactNode; children: ReactNode };

// Buku catatannya beserta pemeriksa rantainya. Hasil pemeriksaan disimpan di sini, karena mata rantai di tiap catatan ikut
// menebal begitu diperiksa. caption: berapa catatannya. tools: saringan dan unduhannya. children: jalan ke halaman lain, di
// bawah catatannya.
export function AuditBook({ entries, caption, tools, empty, children }: Props) {
  const [check, setCheck] = useState<Check | null>(null);
  const [isTampered, setTampered] = useState(false);
  const victim = entries.find(({ seq }, index) => index > 0 && seq !== null);
  const isWhole = check !== null && check.total > 0 && check.problem === null;
  // Contoh di layar saja: seolah-olah satu catatan yang tampil diubah orang.
  const shown = isWhole && isTampered && victim ? { ...check, problem: { kind: "changed" as const, seq: victim.seq!, summary: victim.summary, createdAt: victim.createdAt } } : check;

  return (
    <div className="mt-4 grid grid-cols-1 items-start gap-x-8 gap-y-5 @4xl:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="grid grid-cols-1 gap-5 @4xl:sticky @4xl:top-20">
        <AuditCheck
          check={shown}
          onCheck={(answer) => {
            setCheck(answer);
            setTampered(false);
          }}
          trial={isWhole && victim ? { isOn: isTampered, onToggle: () => setTampered(!isTampered) } : null}
        />
        {tools}
      </div>
      <div id="catatan" className="min-w-0">
        <p role="status" className="sr-only">
          {caption}
        </p>
        {entries.length > 0 ? <AuditTable entries={entries} check={shown} caption={caption} /> : empty}
        {children}
      </div>
    </div>
  );
}
