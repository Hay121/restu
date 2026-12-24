import Link from "next/link";
import { MessagePage } from "@/ui/message-page";

export default function NotFound() {
  return (
    <MessagePage title="Halaman ini tidak ada" text="Alamatnya mungkin salah ketik atau sudah berubah.">
      <Link href="/" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Ke halaman depan
      </Link>
    </MessagePage>
  );
}
