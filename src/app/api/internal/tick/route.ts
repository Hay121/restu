import { after } from "next/server";
import { tick } from "@/agent/runtime/tick";
import { isFromScheduler, refuse } from "@/lib/http";

export const maxDuration = 300;

// Dipanggil penjadwal di basis data tiap menit (docs/PEMASANGAN.md). Penjadwalnya hanya menunggu dua detik, jadi
// jawabannya dikirim dulu, baru pekerjaannya dimulai.
export function POST(request: Request) {
  if (!isFromScheduler(request)) return refuse(401, "Rute ini hanya untuk penyapu berkala.");
  after(() => tick());
  return Response.json({ status: "dimulai" }, { status: 202 });
}
