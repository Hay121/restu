"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import type { TourReason } from "@/agent/llm/status";
import type { Recording } from "@/lib/recording";
import { formatWib } from "@/lib/time";
import { TOUR_REASONS } from "./reasons";

const isKnown = (reason: string | null): reason is TourReason => reason !== null && Object.hasOwn(TOUR_REASONS, reason);

// Menyebut dengan jujur apa yang sedang ditonton, menurut model yang tercatat di rekamannya.
export function RecordingNote({ models, recordedAt }: Pick<Recording<unknown>, "models" | "recordedAt">) {
  const when = formatWib(new Date(recordedAt));
  return (
    <p className="rounded-m border border-garis-kuat bg-permukaan px-4 py-2 text-sm">
      <Suspense>
        <Reason />
      </Suspense>
      {models.includes("naskah") ? (
        <>
          <strong>Ini tayangan ulang tanpa AI.</strong> Langkahnya dari naskah, sedangkan harga, stok, dan pesanannya dihitung sungguhan. Direkam {when}.
        </>
      ) : (
        <>
          <strong>Ini tayangan ulang eksekusi nyata.</strong> Direkam {when} dengan {models.join(", ")}.
        </>
      )}{" "}
      Tombol di layarnya tidak bisa ditekan.
    </p>
  );
}

// Ditempelkan rute "Coba demo" ke alamat halaman ini saat AI-nya tidak bisa dipakai.
function Reason() {
  const reason = useSearchParams().get("sebab");
  if (!isKnown(reason)) return null;
  return <>{TOUR_REASONS[reason]} Pesan baru di toko demo mungkin belum dijawab. </>;
}
