import type { Metadata } from "next";
import Link from "next/link";
import { MessagePage } from "@/ui/message-page";

export const metadata: Metadata = { title: "Halaman ini tidak ada" };

export default function NotFound() {
  return (
    <MessagePage title="Halaman ini tidak ada" text="Alamatnya mungkin salah ketik atau sudah berubah.">
      <Link href="/" className="tombol w-full text-lg sm:w-auto sm:px-9">
        Ke halaman depan
      </Link>
    </MessagePage>
  );
}
