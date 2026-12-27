"use client";

import { useState, type ReactNode } from "react";
import type { AuditEntry } from "@/domain/audit/entry";
import type { AuditCheck as Check } from "@/domain/audit/verify";
import { AuditCheck } from "./audit-check";
import { AuditTable } from "./audit-table";
import { forge } from "./forge";

type Props = { entries: AuditEntry[]; caption: string; tools: ReactNode; empty: ReactNode; children: ReactNode };

// Buku catatannya beserta pemeriksa rantainya. Hasil pemeriksaan disimpan di sini, karena mata rantai di tiap catatan ikut
// menebal begitu diperiksa. caption: berapa catatannya. tools: saringan dan unduhannya. children: jalan ke halaman lain, di
// bawah catatannya.
export function AuditBook({ entries, caption, tools, empty, children }: Props) {
  const [check, setCheck] = useState<Check | null>(null);
  const [isTampered, setTampered] = useState(false);
  const numbered = entries.filter(({ seq }, index) => index > 0 && seq !== null);
  const victim = numbered.find(({ summary }) => forge(summary)) ?? numbered[0];
  const isWhole = check !== null && check.total > 0 && check.problem === null;
  // Contoh di layar saja: seolah-olah satu catatan yang tampil diubah orang.
  const forgery = isWhole && isTampered && victim ? forge(victim.summary) : null;
  const summary = forgery ? forgery.head + forgery.now + forgery.tail : (victim?.summary ?? "");
  const shown = isWhole && isTampered && victim ? { ...check, problem: { kind: "changed" as const, seq: victim.seq!, summary, createdAt: victim.createdAt } } : check;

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
        {entries.length > 0 ? <AuditTable entries={entries} check={shown} caption={caption} forgery={forgery} /> : empty}
        {children}
      </div>
    </div>
  );
}
