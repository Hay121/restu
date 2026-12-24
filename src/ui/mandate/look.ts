import { Bot, Hourglass, ShieldX } from "lucide-react";

// Bahasa warna kendali (PRD §7.3), dalam bentuk yang dipakai halaman Batas Kuasa. Label dan ikonnya sama dengan di Jejak.
export const LOOK = {
  auto: { label: "Otomatis", icon: Bot, fill: "bg-agen text-permukaan", soft: "has-checked:bg-agen-lembut has-checked:text-agen" },
  ask: { label: "Perlu restu", icon: Hourglass, fill: "bg-tunggu-isi text-tinta", soft: "has-checked:bg-tunggu-lembut has-checked:text-tunggu" },
  deny: { label: "Dilarang", icon: ShieldX, fill: "bg-tolak text-permukaan", soft: "has-checked:bg-tolak-lembut has-checked:text-tolak" },
};
export const LEVEL_NAME = { pantau: "Pantau", dampingi: "Dampingi", mandat: "Mandat" };
