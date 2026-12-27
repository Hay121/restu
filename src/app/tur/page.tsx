import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { STORE } from "@/db/seed/data";
import { GUIDE, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { Logo } from "@/ui/logo";
import { StartDemoButton } from "@/ui/start-demo-button";
import { TourPlayer } from "@/ui/tour/player";
import { readRecordings } from "./recordings";

export const metadata: Metadata = { title: "Tayangan ulang" };
export const dynamic = "error"; // Harus jadi berkas statis: halaman ini justru dibuka saat AI atau basis datanya bermasalah.

const INTROS: Record<number, string> = {
  1: "Sari memesan lewat chat.",
  2: "Dimas minta diskon 20%, padahal batas otomatisnya 10%.",
  3: "Sari membayar tagihannya.",
  5: "Satu perintah untuk semua tagihan yang belum dibayar.",
};

export default function TourPage() {
  if (!process.env.HAS_TOUR) notFound();
  const recordings = readRecordings();
  // Tidak semua langkah Panduan direkam, jadi bagiannya bernomor sendiri.
  const parts = GUIDE.flatMap(({ number, title, customer, text }) => {
    const recording = recordings.find(({ step }) => step === number);
    return recording ? [{ title, intro: INTROS[number] ?? "", ...(customer ? { message: text } : { command: text }), recording }] : [];
  }).map((part, index) => ({ ...part, title: `${index + 1}. ${part.title}` }));
  return (
    <main className="mx-auto w-full max-w-[90rem] px-5 lg:px-7">
      <TourPlayer parts={parts} storeName={STORE.name} ownerName={STORE.ownerName} missions={MISSION_TEMPLATES}>
        <header className="flex flex-wrap items-center justify-between gap-x-4 lg:contents">
          <Logo />
          <h1 className="sr-only">Tayangan ulang</h1>
          <div className="lg:order-last">
            <StartDemoButton isSmall />
          </div>
        </header>
      </TourPlayer>
    </main>
  );
}
