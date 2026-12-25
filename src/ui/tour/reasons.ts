import type { TourReason } from "@/agent/llm/status";

// Dipakai di /tur dan di /demo.
export const TOUR_REASONS: Record<TourReason, string> = {
  jatah: "Kuota langsung hari ini habis.",
  gangguan: "AI-nya sedang tidak menjawab.",
};
