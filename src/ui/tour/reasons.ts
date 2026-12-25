import type { TourReason } from "@/agent/llm/status";

// Dipakai di /tur dan di /demo. Halamannya bisa dibaca lama sesudah gangguannya, dan AI-nya bisa saja sudah pulih.
export const TOUR_REASONS: Record<TourReason, string> = {
  jatah: "Kuota langsung hari ini habis.",
  gangguan: "AI-nya tadi gagal menjawab.",
};
