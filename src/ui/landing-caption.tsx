"use client";

import { useSearchParams } from "next/navigation";
import { isPresenting } from "@/lib/presentation";
import { CaptionBar } from "./caption-bar";

// Pembuka video demo, hanya di Mode Presentasi. Angkanya dari BPS, Statistik E-Commerce 2024.
export function LandingCaption() {
  if (!isPresenting({ presentasi: useSearchParams().get("presentasi") })) return null;
  return (
    <div className="mt-4">
      <CaptionBar text="94,76% usaha e-commerce di Indonesia berjualan lewat aplikasi pesan (BPS, 2024). Tiap pesanannya dikerjakan tangan." />
    </div>
  );
}
