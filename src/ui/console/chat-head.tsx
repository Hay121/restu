import { ChevronLeft } from "lucide-react";
import { Avatar } from "@/ui/avatar";
import { ConsoleLink } from "./link";

// Di kiri nama pelanggannya, seperti di aplikasi chat: jalan kembali ke daftarnya, lalu wajahnya yang membuka profilnya.
export const ChatHead = ({ customerId, customerName }: { customerId: string; customerName: string }) => (
  <div className="-ml-3 flex shrink-0 items-center gap-0.5">
    <ConsoleLink href="/percakapan" aria-label="Kembali ke semua percakapan" className="grid size-11 place-items-center rounded-full transition-colors hover:bg-meja-tua">
      <ChevronLeft size={26} strokeWidth={2.2} aria-hidden />
    </ConsoleLink>
    <ConsoleLink href={`/pelanggan/${customerId}`} aria-label={`Profil ${customerName}`} className="rounded-full *:size-13">
      <Avatar name={customerName} size="l" />
    </ConsoleLink>
  </div>
);
