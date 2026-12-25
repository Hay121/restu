"use client";

import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { AuditCheck as Check, AuditProblem } from "@/domain/audit/verify";
import { formatStamp } from "@/lib/time";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";

const count = new Intl.NumberFormat("id-ID");

// Menghitung ulang seluruh rantai catatan toko ini di server, lalu menyebut hasilnya.
export function AuditCheck() {
  const { isSending, problem, run } = useAction();
  const [check, setCheck] = useState<Check | null>(null);

  async function verify(): Promise<string | null> {
    try {
      const response = await fetch("/api/audit/verify", { method: "POST" });
      const answer = await response.json();
      if (response.status === 500) return "Catatannya belum selesai diperiksa karena ada gangguan. Coba sekali lagi.";
      if (!response.ok) return answer.error;
      // Waktunya sampai di sini sebagai teks.
      const broken = answer.problem && { ...answer.problem, createdAt: new Date(answer.problem.createdAt) };
      setCheck({ ...answer, since: answer.since && new Date(answer.since), problem: broken });
      return null;
    } catch {
      return "Catatannya belum diperiksa. Periksa sambunganmu, lalu coba lagi.";
    }
  }

  return (
    <div className="mt-4 rounded-m border border-garis bg-permukaan px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-64 text-sm text-tinta-2">
          Tiap catatan membawa kode yang dihitung dari isinya dan dari kode catatan sebelumnya. Kalau satu saja diubah atau dihapus, kodenya tidak cocok lagi.
        </p>
        <button
          type="button"
          aria-disabled={isSending}
          onClick={() => run(verify)}
          className="min-h-11 cursor-pointer rounded-m bg-tinta px-5 font-semibold text-kertas aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          {isSending ? "Memeriksa…" : "Verifikasi rantai"}
        </button>
      </div>
      <div role="status">{check && !problem && <CheckResult check={check} />}</div>
      <Problem text={problem} />
    </div>
  );
}

export function CheckResult({ check: { total, since, lastHash, problem } }: { check: Check }) {
  if (problem) {
    return (
      <p className="mt-3 flex items-start gap-2 font-semibold text-tolak">
        <ShieldAlert size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden /> <span>{sentenceOf(problem)}</span>
      </p>
    );
  }
  if (!since) return <p className="mt-3">Belum ada catatan yang bisa diperiksa.</p>;
  return (
    <div className="mt-3 flex items-start gap-2">
      <ShieldCheck size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">
          {count.format(total)} catatan cocok, dari {formatStamp(since)} sampai sekarang.
        </p>
        <p className="text-xs text-tinta-2">
          Kode catatan terakhir: <span className="font-mono break-all">{lastHash}</span>
        </p>
      </div>
    </div>
  );
}

// Catatan sebelum yang rusak masih bisa dipercaya. Kecuali bila sambungannya yang putus: catatan yang ditulis ulang bisa di
// kedua sisinya.
function sentenceOf({ kind, seq, summary, createdAt }: AuditProblem): string {
  const entry = `“${summary}” (${formatStamp(createdAt)})`;
  const before = seq > 1 ? ` ${count.format(seq - 1)} catatan sebelumnya masih cocok.` : "";
  const place = `Catatan nomor ${count.format(seq)}`;
  if (kind === "changed") return `${place} diubah sesudah ditulis: ${entry}.${before}`;
  if (kind === "missing") return `${place} hilang. Sesudahnya langsung ${entry}.${before}`;
  if (kind === "unlinked") return `${place} tidak menyambung ke catatan sebelumnya, jadi ada yang ditulis ulang: ${entry}.`;
  return `Ada catatan yang diselipkan tanpa rantai: ${entry}.${before}`;
}
