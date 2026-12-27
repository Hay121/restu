import type { Mood } from "@/ui/art/restu";

type State = { ownerName: string; pending: number; awaiting: number; hasDecided: boolean; isPaused: boolean };

// Yang diucapkan sosok Restu di balonnya, jadi ia menyebut dirinya "aku". Dipisah dari komponennya supaya mudah diuji.
export function greetingOf({ ownerName, pending, awaiting, hasDecided, isPaused }: State): { mood: Mood; text: string } {
  const customers = `${awaiting} pelanggan yang menunggumu.`;
  const waiting = pending > 0 ? `Ada ${pending} yang menunggu restumu.` : awaiting > 0 ? `Ada ${customers}` : null;
  const calm = `Belum ada yang perlu kamu putuskan. Aku sedang ${isPaused ? "dijeda" : "berjaga"}.`;
  if (isPaused) return { mood: "asleep", text: waiting ? `Aku sedang dijeda, ${ownerName}. ${waiting}` : calm };
  // Kartu yang lain bisa saja kedaluwarsa atau ditarik, jadi tidak disebut semuanya sudah diputuskan.
  if (hasDecided) return { mood: "happy", text: `Terima kasih, ${ownerName}. ${pending > 0 ? `Tinggal ${pending} lagi.` : awaiting > 0 ? `Tinggal ${customers}` : "Tidak ada lagi yang menunggu restumu."}` };
  return waiting ? { mood: "asking", text: `Permisi, ${ownerName}. ${waiting}` } : { mood: "calm", text: calm };
}
