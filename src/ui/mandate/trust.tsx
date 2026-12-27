import { Check } from "lucide-react";
import type { TrustView } from "@/agent/trust/view";
import { formatDate } from "@/lib/time";
import { TextLink } from "@/ui/console/link";
import { Section } from "@/ui/console/page";

type Pattern = TrustView["patterns"][number];

// Rekam jejak tiap pola permintaan (PRD §5.7), dan kenapa batasnya belum diusulkan naik. Bentuknya kartu cap toko: tiap
// persetujuan tanpa ubahan mendapat satu cap, dan kartu yang penuh menjadi usulan.
export const Trust = ({ target, patterns }: TrustView) => (
  <Section title="Naik Kepercayaan">
    <p className="mt-1">
      Sesudah {target} persetujuan berturut-turut tanpa ubahan untuk permintaan yang serupa, Restu mengusulkan batasnya dinaikkan. Batasnya hanya naik kalau kamu menyetujui usulan itu.
    </p>
    {patterns.length === 0 ? (
      <div className="mt-6 bg-kertas px-5 py-5 shadow-kertas">
        <Caps filled={0} target={target} />
        <p className="mt-3">Belum ada yang dihitung. Hitungannya mulai begitu kamu memutuskan permintaan di atas batas otomatis.</p>
      </div>
    ) : (
      <ul className="mt-6 grid gap-5">
        {patterns.map((pattern) => (
          <PatternCard key={pattern.key} pattern={pattern} target={target} />
        ))}
      </ul>
    )}
  </Section>
);

function PatternCard({ pattern: { name, progress, approved, edited, rejected, ...pattern }, target }: { pattern: Pattern; target: number }) {
  const streak = Math.min(pattern.streak, target);
  const isCounted = !["unused", "automatic", "highest"].includes(progress.kind);
  const record = [approved > 0 && `${approved} disetujui`, edited > 0 && `${edited} diubah`, rejected > 0 && `${rejected} ditolak`].filter(Boolean);
  return (
    <li className="bg-kertas px-5 py-4 shadow-kertas">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-lg font-extrabold first-letter:uppercase">{name}</span>{" "}
        {isCounted && (
          <span className="font-bold tabular-nums">
            {streak} dari {target}
          </span>
        )}
      </p>
      {isCounted && <Caps filled={streak} target={target} />}
      <p className="mt-2 font-semibold">{sentenceOf(progress)}</p>
      <p className="text-sm text-tinta-2">{record.join(", ")}</p>
      {progress.kind === "proposed" && <TextLink href="/restu">Buka Kotak Restu</TextLink>}
    </li>
  );
}

const Caps = ({ filled, target }: { filled: number; target: number }) => (
  <div aria-hidden className="mt-2 flex flex-wrap gap-2">
    {Array.from({ length: target }, (_, index) => (
      <span key={index} className={`grid size-10 place-items-center rounded-full ${index < filled ? "bg-restu text-kertas" : "border-[1.5px] border-dashed border-garis-kuat"}`}>
        {index < filled && <Check size={22} strokeWidth={3} />}
      </span>
    ))}
  </div>
);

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
