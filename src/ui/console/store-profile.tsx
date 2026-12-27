import { MapPin, Phone, ReceiptText, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { StoreProfile as Profile } from "@/domain/store/profile";
import { StoreEmblem } from "@/ui/art/scenes";
import { Avatar } from "@/ui/avatar";

// Kartu nama toko, di atas tumpukannya. Warna sisi depannya sama dengan warna lambangnya, jadi lingkaran lambangnya menyatu
// dan yang terlihat hanya cangkir dan hujannya. Kalau hurufnya dibesarkan, namanya memakai seluruh lebarnya dan lambangnya pindah ke bawah.
export const StoreProfile = ({ profile: { name, ownerName, phone, originAddress, originPostalCode, orderPrefix } }: { profile: Profile }) => (
  <div className="relative isolate mt-4">
    <span aria-hidden className="absolute inset-0 -z-20 translate-y-1 rotate-[1.6deg] bg-kertas shadow-kertas" />
    <span aria-hidden className="absolute inset-0 -z-10 -rotate-[0.9deg] bg-kertas shadow-kertas" />
    <div className="bg-kertas pb-5 shadow-kertas">
      <div className="relative flex min-h-40 items-end overflow-hidden bg-[#2f575b] p-5 pb-[48%] text-kertas @3xs:pb-5">
        <StoreEmblem className="absolute -right-3 -bottom-5 w-[48%] max-w-44" />
        <p className="relative text-2xl leading-[1.05] font-extrabold tracking-[-0.03em] wrap-anywhere @3xs:max-w-[58%] sm:text-3xl">
          <span className="sr-only">Nama toko </span>
          {name}
        </p>
      </div>
      <dl className="grid gap-x-6 gap-y-4 p-5 pb-4 @sm:grid-cols-2">
        <Line label="Pemilik" lead={<Avatar name={ownerName} />}>
          {ownerName}
        </Line>
        <Line label="Alamat pengirim" lead={<Mark icon={MapPin} />}>
          {originAddress} {originPostalCode}
        </Line>
        <Line label="Telepon untuk kurir" lead={<Mark icon={Phone} />}>
          {phone || "Belum diisi"}
        </Line>
        <Line label="Kode pesanan" lead={<Mark icon={ReceiptText} />}>
          Diawali {orderPrefix}
        </Line>
      </dl>
      <p className="px-5 text-sm text-tinta-2">Restu membacanya saat membalas, kurir saat menjemput.</p>
    </div>
  </div>
);

const Line = ({ label, lead, children }: { label: string; lead: ReactNode; children: ReactNode }) => (
  <div className="relative min-h-11 pt-13 @3xs:pt-0 @3xs:pl-14">
    <dt className="text-sm text-tinta-2">
      <span className="absolute top-0 left-0">{lead}</span>
      {label}
    </dt>
    <dd className="leading-snug font-bold wrap-anywhere">{children}</dd>
  </div>
);

const Mark = ({ icon: Icon }: { icon: LucideIcon }) => (
  <span aria-hidden className="grid size-11 place-items-center rounded-full bg-air">
    <Icon size={20} strokeWidth={1.9} />
  </span>
);
