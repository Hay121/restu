import { FACES } from "@/ui/art/faces";

const TITLES = /^(bapak|bu|ibu|kak|mas|mbak|pak)\s+/i;
const TONES = ["bg-orang-1", "bg-orang-2", "bg-orang-3", "bg-orang-4", "bg-orang-5", "bg-orang-6"];
const SIZE = { s: "size-8 text-xs", m: "size-11 text-sm", l: "size-16 text-xl" };

// Wajah atau inisial, supaya orangnya dikenali sekilas di daftar. Warna inisialnya tetap untuk nama yang sama, dan di luar
// warna kendali (PRD §7.3) supaya tidak disangka status.
export function Avatar({ name, size = "m" }: { name: string; size?: keyof typeof SIZE }) {
  const face = FACES.get(name);
  if (face) {
    return (
      <svg viewBox="0 0 48 48" aria-hidden className={`shrink-0 rounded-full ${SIZE[size]}`}>
        {face}
      </svg>
    );
  }
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold text-kertas ${SIZE[size]} ${toneOf(name)}`}>
      {initialsOf(name)}
    </span>
  );
}

// Paling banyak dua huruf, tanpa sapaannya: "Mbak Intan" menjadi "I".
export function initialsOf(name: string): string {
  const words = name.trim().replace(TITLES, "").split(/\s+/).slice(0, 2);
  return words.map((word) => word.charAt(0).toUpperCase()).join("") || "?";
}

export function toneOf(name: string): string {
  const sum = Array.from(name).reduce((total, letter) => (total * 33 + letter.codePointAt(0)!) % 100_003, 0);
  return TONES[sum % TONES.length]!;
}
