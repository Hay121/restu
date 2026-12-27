import type { Metadata } from "next";
import { ConsoleLink } from "@/ui/console/link";
import { Message } from "@/ui/message-page";

export const metadata: Metadata = { title: "Tidak ada di tokomu" };

export default function ConsoleNotFound() {
  return (
    <main id="isi" tabIndex={-1} className="@container w-full px-4 pb-14 outline-none sm:px-5 lg:px-9">
      <Message title="Tidak ada di tokomu" text="Alamatnya mungkin salah ketik, atau isinya milik toko demo yang sudah terhapus.">
        <ConsoleLink href="/beranda" className="tombol w-full text-lg sm:w-auto sm:px-9">
          Ke Beranda
        </ConsoleLink>
      </Message>
    </main>
  );
}
