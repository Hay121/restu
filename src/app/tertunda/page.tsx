import type { Metadata } from "next";
import { JudgeCodeForm } from "@/ui/judge-code-form";
import { MessagePage } from "@/ui/message-page";
import { StartDemoButton } from "@/ui/start-demo-button";
import { TourLink } from "@/ui/tour/tour-link";
import { VideoLink } from "@/ui/video-link";

export const metadata: Metadata = { title: "Toko demo tertunda" };

const OWN_STORE = "Tanpa kode pun semua fiturnya bisa dicoba di toko demomu sendiri.";
const REASONS = {
  gangguan: { title: "Toko demo belum bisa dibuat", text: "Ada gangguan di sisi kami. Coba lagi sebentar lagi." },
  batas: {
    title: "Jatah toko demo dari jaringanmu habis",
    text: "Jumlah toko baru per jam dibatasi untuk tiap jaringan internet. Coba lagi di awal jam berikutnya, atau pakai jaringan lain.",
  },
  kode: { title: "Kode Juri itu tidak cocok", text: `Periksa lagi hurufnya. Huruf besar dan kecil dibedakan. ${OWN_STORE}` },
  "kode-batas": {
    title: "Terlalu banyak kode yang salah",
    text: `Percobaan dari jaringanmu dihentikan dulu sampai awal jam berikutnya. ${OWN_STORE}`,
  },
};
const isKnown = (reason: unknown): reason is keyof typeof REASONS => typeof reason === "string" && Object.hasOwn(REASONS, reason);

// Tujuan kedua formulir di halaman depan saat tokonya tidak bisa dibuka. Lihat src/app/api/demo/start/route.ts.
export default async function PostponedPage({ searchParams }: PageProps<"/tertunda">) {
  const { alasan } = await searchParams;
  const reason = isKnown(alasan) ? alasan : "gangguan";
  return (
    <MessagePage {...REASONS[reason]}>
      {reason === "kode" && (
        <div className="mb-8">
          <JudgeCodeForm />
        </div>
      )}
      <StartDemoButton />
      {(reason === "gangguan" || reason === "batas") && (
        <p className="mt-4">
          <TourLink />
        </p>
      )}
      <VideoLink />
    </MessagePage>
  );
}
