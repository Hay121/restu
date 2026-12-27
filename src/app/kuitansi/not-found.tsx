import type { Metadata } from "next";
import Link from "next/link";
import { MessagePage } from "@/ui/message-page";

export const metadata: Metadata = { title: "Kuitansi tidak ditemukan" };

export default function ReceiptNotFound() {
  return (
    <MessagePage title="Kuitansi ini tidak ditemukan" text="Mungkin alamatnya terpotong. Coba buka lagi dari pesan tokonya.">
      <Link href="/" className="tombol w-full text-lg sm:w-auto sm:px-9">
        Ke halaman depan
      </Link>
    </MessagePage>
  );
}
