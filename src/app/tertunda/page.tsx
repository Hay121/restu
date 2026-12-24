import type { Metadata } from "next";
import { MessagePage } from "@/ui/message-page";
import { StartDemoButton } from "@/ui/start-demo-button";

export const metadata: Metadata = { title: "Toko demo tertunda" };

// Tujuan tombol "Coba demo" saat toko tidak bisa dibuat. Lihat src/app/api/demo/start/route.ts.
export default async function PostponedPage({ searchParams }: PageProps<"/tertunda">) {
  const { alasan } = await searchParams;
  return alasan === "batas" ? (
    <MessagePage
      title="Jatah toko demo dari jaringanmu habis"
      text="Jumlah toko baru per jam dibatasi untuk tiap jaringan internet. Coba lagi di awal jam berikutnya, atau pakai jaringan lain."
    >
      <StartDemoButton />
    </MessagePage>
  ) : (
    <MessagePage title="Toko demo belum bisa dibuat" text="Ada gangguan di sisi kami. Coba lagi sebentar lagi.">
      <StartDemoButton />
    </MessagePage>
  );
}
