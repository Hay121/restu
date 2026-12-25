import type { TrustView } from "@/agent/trust/view";
import { formatDate } from "@/lib/time";
import { TextLink } from "@/ui/console/link";
import { EmptyState } from "@/ui/console/page";

type Pattern = TrustView["patterns"][number];

// Rekam jejak tiap pola permintaan (PRD §5.7), dan kenapa batasnya belum diusulkan naik.
export function Trust({ target, patterns }: TrustView) {
  return (
    <section aria-labelledby="kepercayaan">
      <h2 id="kepercayaan" className="text-xl font-bold">
        Naik Kepercayaan
      </h2>
      <p className="mt-1 text-tinta-2">
        Sesudah {target} persetujuan berturut-turut tanpa ubahan untuk permintaan yang serupa, Restu mengusulkan batasnya dinaikkan. Batasnya hanya naik kalau kamu menyetujui usulan itu.
      </p>
      {patterns.length === 0 ? (
        <EmptyState text="Belum ada yang dihitung. Hitungannya mulai begitu kamu memutuskan permintaan di atas batas otomatis." />
      ) : (
        <ul className="mt-4">
          {patterns.map((pattern) => (
            <PatternRow key={pattern.key} pattern={pattern} target={target} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PatternRow({ pattern: { name, progress, approved, edited, rejected, ...pattern }, target }: { pattern: Pattern; target: number }) {
  const streak = Math.min(pattern.streak, target);
  const isCounted = !["unused", "automatic", "highest"].includes(progress.kind);
  const record = [approved > 0 && `${approved} disetujui`, edited > 0 && `${edited} diubah`, rejected > 0 && `${rejected} ditolak`].filter(Boolean);
  return (
    <li className="border-t border-garis py-3">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold first-letter:uppercase">{name}</span>{" "}
        {isCounted && (
          <span className="text-sm tabular-nums">
            {streak} dari {target}
          </span>
        )}
      </p>
      {isCounted && (
        <div aria-hidden className="mt-1.5 mb-2 flex gap-1">
          {Array.from({ length: target }, (_, index) => (
            <span key={index} className={`h-1.5 flex-1 rounded-full ${index < streak ? "bg-restu" : "bg-garis"}`} />
          ))}
        </div>
      )}
      <p className="text-sm">{sentenceOf(progress)}</p>
      <p className="text-sm text-tinta-2">{record.join(", ")}</p>
      {progress.kind === "proposed" && <TextLink href="/restu">Buka Kotak Restu</TextLink>}
    </li>
  );
}

function sentenceOf(progress: Pattern["progress"]): string {
  switch (progress.kind) {
    case "proposed":
      return "Usulan kenaikannya menunggu keputusanmu.";
    case "unused":
      return "Tidak diusulkan selama aksi ini tidak boleh otomatis.";
    case "automatic":
      return "Sudah otomatis, jadi tidak ditanyakan lagi.";
    case "highest":
      return "Di atas batas tertinggi yang bisa diusulkan.";
    case "queued":
      return "Menunggu usulan lain untuk batas yang sama kamu putuskan.";
    case "held":
      return `Ditahan sampai ${formatDate(progress.until)}, karena kamu menolak permintaan sebesar ini atau lebih kecil.`;
    case "counting":
      return `Kurang ${progress.left} persetujuan lagi tanpa ubahan.`;
    case "due":
      return "Rentetannya sudah genap. Persetujuan berikutnya mengajukan usulannya lagi.";
  }
}
