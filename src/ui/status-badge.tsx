"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Health } from "@/agent/health";

const LABEL: Record<Health["status"], string> = { ok: "Layanan berjalan", terbatas: "AI sedang terbatas", gangguan: "Sedang ada gangguan" };

// Keadaannya ditanyakan sesudah halaman tampil, jadi halaman depan tetap statis dan tidak menunggu basis data.
export function StatusBadge() {
  const [status, setStatus] = useState<Health["status"] | null>(null);

  useEffect(() => {
    void readStatus().then(setStatus);
  }, []);

  const Icon = status === "ok" ? CircleCheck : TriangleAlert;
  return (
    <Link href="/status" className="inline-flex min-h-11 items-center gap-1.5 font-bold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]">
      {status && <Icon size={17} strokeWidth={2.2} aria-hidden />}
      {status ? LABEL[status] : "Status layanan"}
    </Link>
  );
}

// null bila pengunjungnya sendiri yang sedang tanpa sambungan.
async function readStatus(): Promise<Health["status"] | null> {
  const response = await fetch("/api/health").catch(() => null);
  if (!response) return null;
  const { status } = (await response.json().catch(() => ({}))) as Partial<Health>;
  return status ?? "gangguan";
}
