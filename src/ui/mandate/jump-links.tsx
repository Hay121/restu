import { TEXT_LINK } from "@/ui/console/link";

const PLACES = [
  { id: "uang", label: "Uang" },
  { id: "pekerjaan", label: "Pekerjaan" },
  { id: "sekring", label: "Sekring" },
  { id: "catatan", label: "Catatan" },
  { id: "riwayat", label: "Riwayat" },
];

// Jalan pintas ke bagian-bagian Batas Kuasa, karena halamannya panjang. Catatannya bisa dimatikan lewat FEATURE_TRUST.
export const JumpLinks = ({ hasNotes }: { hasNotes: boolean }) => (
  <nav aria-label="Bagian halaman ini">
    <ul className="flex flex-wrap gap-x-3.5 text-sm sm:gap-x-5 sm:text-base">
      {PLACES.filter(({ id }) => hasNotes || id !== "catatan").map(({ id, label }) => (
        <li key={id}>
          <a href={`#${id}`} className={`${TEXT_LINK} min-w-11`}>
            {label}
          </a>
        </li>
      ))}
    </ul>
  </nav>
);
