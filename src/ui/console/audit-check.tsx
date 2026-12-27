"use client";

import type { AuditCheck as Check, AuditProblem } from "@/domain/audit/verify";
import { formatStamp } from "@/lib/time";
import { Fold } from "@/ui/fold";
import { Problem } from "@/ui/problem";
import { useAction } from "@/ui/use-action";
import { AuditChain, SWEEP_MS } from "./audit-chain";
import { TextLink } from "./link";

const count = new Intl.NumberFormat("id-ID");

type Props = {
  check: Check | null;
  onCheck: (check: Check | null) => void;
  trial: { isOn: boolean; onToggle: () => void } | null; // Contoh catatan yang diubah orang, sesudah rantainya terbukti utuh.
};

// Menghitung ulang seluruh rantai catatan toko ini di server, lalu menyebut hasilnya.
export function AuditCheck({ check, onCheck, trial }: Props) {
  const { isSending, problem, run } = useAction();
  const broken = check?.problem ?? null;
  const isBrief = (!check || isSending) && !problem; // Di ponsel tombolnya di sebelah penjelasannya, supaya daftarnya cepat terlihat.

  const verify = () =>
    run(async () => {
      onCheck(null);
      const answer = await askServer();
      if (typeof answer === "string") return answer;
      onCheck(answer);
      await sweep();
      return null;
    });

  return (
    <section aria-label="Pemeriksaan rantai" className="bg-kertas shadow-kertas">
      <AuditChain part={check ? provenPart(check) : 0} outcome={isSending ? "checking" : !check ? "idle" : broken ? "broken" : "whole"} />
      <div className={`px-5 pb-5 ${isBrief ? "flex flex-wrap items-center gap-x-4 @4xl:block" : ""}`}>
        {/* Tinggi terendahnya tetap, supaya daftar di bawahnya tidak melompat selama diperiksa. */}
        <div className={`min-h-18 ${isBrief ? "min-w-0 flex-1 basis-24 content-center @4xl:content-start" : ""}`}>
          {!check && !isSending && (
            <p className="text-sm @4xl:text-base">
              <span className="hidden @4xl:inline">Tiap catatan terkait ke catatan sebelumnya. </span>Satu saja diubah atau dihapus, rantainya putus.
            </p>
          )}
          <div role="status">
            {isSending ? (
              <p className="text-lg leading-snug font-extrabold">{check ? `Mencocokkan ${count.format(check.total)} catatan…` : "Membuka catatannya…"}</p>
            ) : (
              check && (
                <div key={broken?.seq ?? "utuh"} className="motion-safe:animate-cetak">
                  {trial?.isOn && <p className="mb-1.5 w-fit rounded-s bg-tinta px-2 py-0.5 text-sm font-bold text-kertas">Contoh di layar saja</p>}
                  <CheckResult check={check} />
                </div>
              )
            )}
          </div>
        </div>
        {trial?.isOn && <p className="mt-1.5 text-sm text-tinta-2">Begini jadinya kalau ada yang mengubah satu catatan diam-diam. Catatan aslimu tetap utuh.</p>}
        {broken && !trial?.isOn && !isSending && <TextLink href={pageOf(broken)}>Lihat catatannya</TextLink>}
        <Problem text={problem} />
        <div className={`flex flex-wrap gap-2.5 ${isBrief ? "@4xl:mt-3" : "mt-3"}`}>
          <button type="button" aria-disabled={isSending} onClick={verify} className={`tombol grow @3xs:whitespace-nowrap ${check && !isSending ? "tombol-polos tombol-kecil" : ""}`}>
            {isSending ? "Memeriksa…" : check ? "Verifikasi lagi" : "Verifikasi rantai"}
          </button>
          {trial && !isSending && (
            <button type="button" onClick={trial.onToggle} className={`tombol tombol-kecil grow ${trial.isOn ? "" : "tombol-polos"}`}>
              {trial.isOn ? "Kembalikan" : "Coba ubah satu"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// Hasil pemeriksaannya, atau kalimat sebabnya bila tidak jadi diperiksa.
async function askServer(): Promise<Check | string> {
  try {
    const response = await fetch("/api/audit/verify", { method: "POST" });
    const answer = await response.json();
    if (response.status === 500) return "Catatannya belum selesai diperiksa karena ada gangguan. Coba sekali lagi.";
    if (!response.ok) return answer.error;
    // Waktunya sampai di sini sebagai teks.
    const problem = answer.problem && { ...answer.problem, createdAt: new Date(answer.problem.createdAt) };
    return { ...answer, since: answer.since && new Date(answer.since), problem };
  } catch {
    return "Catatannya belum diperiksa. Periksa sambunganmu, lalu coba lagi.";
  }
}

// Hasilnya baru disebut sesudah kaca pembesarnya sampai di ujung. Yang mematikan gerak tidak perlu menunggu.
const sweep = () => new Promise<void>((done) => setTimeout(done, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SWEEP_MS));

// Bagian rantai sebelum catatan yang rusak. Kecuali bila sambungannya yang putus, lihat sentenceOf.
const provenPart = ({ total, problem }: Check) => (total === 0 || problem?.kind === "unlinked" ? 0 : problem ? (problem.seq - 1) / total : 1);

// Halaman yang memuat catatan bermasalahnya di baris teratas. Yang tanpa nomor selalu paling atas di halaman pertama, dan
// untuk yang hilang ditampilkan juga catatan sesudahnya.
export const pageOf = ({ kind, seq }: AuditProblem) => (kind === "unchained" ? "/audit" : `/audit?sebelum=${seq + (kind === "missing" ? 2 : 1)}`);

export function CheckResult({ check: { total, since, lastHash, problem } }: { check: Check }) {
  if (problem) return <p className="font-bold text-tolak">{sentenceOf(problem)}</p>;
  if (!since) return <p className="font-bold">Belum ada catatan yang bisa diperiksa.</p>;
  return (
    <>
      <p className="text-lg leading-snug font-extrabold">
        {count.format(total)} catatan cocok, dari {formatStamp(since)} sampai sekarang.
      </p>
      <Fold title="Kode catatan terakhir" className="text-sm">
        <span className="block rounded-s bg-air px-3 py-2 font-mono break-all select-all">{lastHash}</span>
      </Fold>
    </>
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
