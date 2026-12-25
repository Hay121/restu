import Link from "next/link";

// Jalan lain untuk melihat Restu bekerja saat AI, basis data, atau toko demonya bermasalah.
export const TourLink = () =>
  process.env.HAS_TOUR ? (
    <Link href="/tur" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
      Tonton tayangan ulang
    </Link>
  ) : null;
