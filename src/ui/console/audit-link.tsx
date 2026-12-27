import type { CSSProperties } from "react";
import type { AuditEntry } from "@/domain/audit/entry";
import type { AuditCheck } from "@/domain/audit/verify";

// unchecked: belum diperiksa, atau tidak bisa dipastikan karena rantainya putus.
export type LinkState = "unchecked" | "matched" | "broken";

const STEP_MS = 40; // Jeda antarmata rantai saat menebal, jadi satu halaman selesai bersama kaca pembesarnya.

// Yang masuk sesudah pemeriksaannya belum ikut diperiksa. Bila sambungannya yang putus, yang ditulis ulang bisa catatan
// sebelumnya, jadi tidak ada yang boleh disebut masih cocok.
export function linkOf({ seq }: Pick<AuditEntry, "seq">, check: AuditCheck | null): LinkState {
  if (!check) return "unchecked";
  const { problem, total } = check;
  if (seq === null) return problem?.kind === "unchained" ? "broken" : "unchecked";
  if (!problem) return seq <= total ? "matched" : "unchecked";
  if (seq === problem.seq && problem.kind !== "unchained") return "broken";
  return seq < problem.seq && problem.kind !== "unlinked" ? "matched" : "unchecked";
}

const RING: Record<LinkState, string> = {
  unchecked: "border-arsip-garis bg-arsip",
  matched: "border-tinta bg-kertas motion-safe:delay-(--jeda)",
  broken: "border-tolak bg-kertas text-tolak motion-safe:delay-(--jeda)",
};
const JOINT: Record<LinkState, string> = {
  unchecked: "bg-arsip-garis",
  matched: "bg-tinta motion-safe:delay-(--jeda)",
  broken: "bg-tolak [mask:linear-gradient(black_35%,transparent_0_65%,black_0)]",
};

type Props = { seq: number | null; nextSeq: number | null | undefined; order: number; state: LinkState };

// Nomor catatan sebagai satu mata rantai, dengan sambungannya ke catatan di bawahnya. Sambungannya putus-putus bila ada
// catatan lain di antaranya yang tidak tampil, karena disaring atau ada di halaman berikutnya.
export function ChainLink({ seq, nextSeq, order, state }: Props) {
  if (seq === null) return <span className="text-xs leading-tight font-bold text-tolak">Tanpa nomor</span>;
  const isNext = nextSeq === seq - 1;
  return (
    <span style={{ "--jeda": `${order * STEP_MS}ms` } as CSSProperties} className="contents">
      <span className={`grid min-h-[30px] min-w-11 place-items-center rounded-full border-4 px-1 text-xs font-extrabold tabular-nums motion-safe:transition-colors motion-safe:duration-200 ${RING[state]}`}>
        <span>
          <span className="sr-only">No. </span>
          {seq}
        </span>
      </span>
      {seq > 1 && (
        <span
          aria-hidden
          className={`pointer-events-none absolute top-6 hidden @3xs:block ${nextSeq === undefined ? "-bottom-7" : "-bottom-[30px]"} left-1/2 z-10 w-1.5 -translate-x-1/2 rounded-full motion-safe:transition-colors motion-safe:duration-200 ${JOINT[state]} ${isNext || state === "broken" ? "" : "[mask:repeating-linear-gradient(black_0_5px,transparent_5px_9px)]"}`}
        />
      )}
    </span>
  );
}
