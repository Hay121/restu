import type { Mood } from "@/ui/art/restu";

type State = { ownerName: string; pending: number; hasDecided: boolean; isPaused: boolean };

// Dipisah dari komponennya, karena halaman yang dirakit di server juga memakai kalimatnya.
export function greetingOf({ ownerName, pending, hasDecided, isPaused }: State): { mood: Mood; text: string } {
  const waiting = `Ada ${pending} yang menunggu restumu.`;
  if (isPaused) return { mood: "asleep", text: pending > 0 ? `Restu sedang dijeda, ${ownerName}. ${waiting}` : calmLine(isPaused) };
  // Kartu yang lain bisa saja kedaluwarsa atau ditarik, jadi tidak disebut semuanya sudah diputuskan.
  if (hasDecided) return { mood: "happy", text: `Terima kasih, ${ownerName}. ${pending > 0 ? `Tinggal ${pending} lagi.` : "Tidak ada lagi yang menunggu restumu."}` };
  return pending > 0 ? { mood: "asking", text: `Permisi, ${ownerName}. ${waiting}` } : { mood: "calm", text: calmLine(isPaused) };
}

// Kalimatnya dari PRD §7.7.
export const calmLine = (isPaused: boolean) => `Belum ada yang perlu kamu putuskan. ${isPaused ? "Restu sedang dijeda." : "Restu sedang berjaga."}`;
