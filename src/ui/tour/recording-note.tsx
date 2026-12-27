"use client";

import { ChevronDown } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import type { TourReason } from "@/agent/llm/status";
import type { Recording } from "@/lib/recording";
import { formatWib } from "@/lib/time";
import { Unbroken } from "@/ui/unbroken";
import { TOUR_REASONS } from "./reasons";

const isKnown = (reason: string | null): reason is TourReason => reason !== null && Object.hasOwn(TOUR_REASONS, reason);

// Menyebut dengan jujur apa yang sedang ditonton, menurut model yang tercatat di rekamannya. Yang selalu terlihat cukup satu
// kalimat, supaya di ponsel tayangannya kebagian tempat. Selebihnya dibuka dengan menekannya.
export function RecordingNote({ models, recordedAt }: Pick<Recording<unknown>, "models" | "recordedAt">) {
  const isScripted = models.includes("naskah");
  const when = formatWib(new Date(recordedAt));
  return (
    <details className="group bg-arsip text-sm leading-snug shadow-kertas max-lg:-mx-1.5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-1.5 sm:px-4 [&::-webkit-details-marker]:hidden">
        <span>
          <Suspense>
            <Reason />
          </Suspense>
          <strong>{`Ini tayangan ulang ${isScripted ? "tanpa AI" : "eksekusi nyata"}.`}</strong>
        </span>
        <ChevronDown size={18} strokeWidth={2.2} aria-hidden className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" />
      </summary>
      <p className="px-3 pb-2.5 sm:px-4">
        <Unbroken text={isScripted ? `Langkahnya dari naskah, harga dan stoknya dihitung sungguhan. Direkam ${when}.` : `Direkam ${when} dengan ${models.join(", ")}.`} /> Tombol di layarnya tidak bisa ditekan.
        <Suspense>
          <Warning />
        </Suspense>
      </p>
    </details>
  );
}

// Ditempelkan rute "Coba demo" ke alamat halaman ini saat AI-nya tidak bisa dipakai.
function useReason() {
  const reason = useSearchParams().get("sebab");
  return isKnown(reason) ? TOUR_REASONS[reason] : null;
}

function Reason() {
  const reason = useReason();
  return reason && <>{reason} </>;
}

const Warning = () => useReason() && <> Pesan baru di toko demo mungkin belum dijawab.</>;
