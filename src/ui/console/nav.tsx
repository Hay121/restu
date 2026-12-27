"use client";

import { Footprints, House, ListChecks, Menu, MessageCircle, MonitorPlay, Package, ReceiptText, ScrollText, Settings, ShieldCheck, SlidersHorizontal, Stamp, Users, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { Avatar } from "@/ui/avatar";
import { ConsoleLink } from "./link";
import { PendingIcon } from "./pending-icon";

// note: untuk apa halamannya, ditulis di menu profil.
type Item = { href: string; label: string; shortLabel?: string; note?: string; icon: LucideIcon };

// Yang dibuka tiap hari (PRD §7.4). Di ponsel kelimanya menjadi navigasi bawah, sisanya di menu profil.
const DAILY: Item[] = [
  { href: "/beranda", label: "Beranda", icon: House },
  { href: "/restu", label: "Kotak Restu", shortLabel: "Restu", icon: Stamp },
  { href: "/percakapan", label: "Percakapan", shortLabel: "Chat", icon: MessageCircle },
  { href: "/pesanan", label: "Pesanan", icon: ReceiptText },
  { href: "/misi", label: "Misi", icon: ListChecks },
];
const OTHER: Item[] = [
  { href: "/jejak", label: "Jejak", note: "Langkah demi langkah kerja Restu", icon: Footprints },
  { href: "/batas-kuasa", label: "Batas Kuasa", note: "Batas diskon dan izin Restu", icon: SlidersHorizontal },
  { href: "/katalog", label: "Katalog", note: "Barang, harga, dan stok", icon: Package },
  { href: "/pelanggan", label: "Pelanggan", note: "Kontak dan riwayat belanjanya", icon: Users },
  { href: "/audit", label: "Audit", note: "Siapa mengubah apa, dan kapan", icon: ScrollText },
  { href: "/uji-batas", label: "Uji Batas", note: "Coba akali Restu dengan aman", icon: ShieldCheck },
  { href: "/pengaturan", label: "Pengaturan", note: "Telegram dan toko demomu", icon: Settings },
  { href: "/demo", label: "Panggung Demo", note: "Coba sebagai pelanggan", icon: MonitorPlay },
];

// Yang menunggu pemilik, menurut menunya.
export type Waiting = { decisions: number; replies: number };

// Yang sedang terbuka: secarik kertas yang terselip dari tepi layar.
const SIDE_LINK =
  "relative isolate flex min-h-11 items-center gap-3 pr-4 pl-7 font-semibold -outline-offset-3 not-aria-[current]:hover:bg-tinta/10 aria-[current]:font-extrabold aria-[current]:bayang-kertas aria-[current]:before:absolute aria-[current]:before:inset-0 aria-[current]:before:-z-10 aria-[current]:before:bg-kertas aria-[current]:before:lubang-kanan";

// hidden: alamat menu yang fiturnya dimatikan.
export function SideNav({ waiting, hidden }: { waiting: Waiting; hidden: string[] }) {
  const currentOf = useCurrent();
  return (
    <nav aria-label="Menu" className="grid gap-3">
      {[DAILY, OTHER].map((items, index) => (
        <ul key={index} className="grid pr-4 not-first:border-t-2 not-first:border-dashed not-first:border-tinta/30 not-first:pt-3">
          {shown(items, hidden).map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <ConsoleLink href={href} aria-current={currentOf(href)} className={SIDE_LINK}>
                <PendingIcon>
                  <Icon size={20} strokeWidth={1.9} aria-hidden />
                </PendingIcon>
                <span className="grow">{label}</span>
                <Count href={href} waiting={waiting} className="h-5 min-w-5 px-1 text-xs" />
              </ConsoleLink>
            </li>
          ))}
        </ul>
      ))}
    </nav>
  );
}

// Menu yang terbuka menyatu dengan mejanya. Tingginya tetap 70 px dan hurufnya mengikuti lebar layar, jadi kelima menunya
// selalu muat walau huruf peramban dibesarkan. Tempatnya disediakan kaki halaman (src/ui/site-footer.tsx).
export function BottomNav({ waiting }: { waiting: Waiting }) {
  const currentOf = useCurrent();
  return (
    <nav aria-label="Menu utama" className="fixed inset-x-0 bottom-0 z-20 bg-tinta px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid grid-cols-5">
        {DAILY.map(({ href, label, shortLabel, icon: Icon }) => (
          <li key={href}>
            <ConsoleLink
              href={href}
              aria-current={currentOf(href)}
              className="group mb-[6px] flex h-[64px] flex-col items-center justify-center gap-[4px] rounded-b-[16px] text-[min(0.8125rem,3.5vw)] font-semibold text-tinta-pudar -outline-offset-5 outline-kertas aria-[current]:bg-meja aria-[current]:font-extrabold aria-[current]:text-tinta aria-[current]:outline-tinta"
            >
              {shortLabel ?? label}
              <span className="relative order-first">
                <PendingIcon>
                  <Icon size={23} strokeWidth={1.9} aria-hidden />
                </PendingIcon>
                <Count href={href} waiting={waiting} className="absolute top-[-8px] left-[17px] h-[20px] min-w-[20px] px-[4px] text-[12px] ring-[2.5px] ring-tinta group-aria-[current]:ring-meja" />
              </span>
            </ConsoleLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Menu profil di ponsel. Buka dan tutupnya dikerjakan peramban (popover); yang perlu ditutup sendiri hanya sesudah
// tautannya ditekan, karena berpindah halaman tidak memuat ulang kerangkanya.
export function MoreMenu({ ownerName, hidden, children }: { ownerName: string; hidden: string[]; children: React.ReactNode }) {
  const currentOf = useCurrent();
  return (
    <div className="lg:hidden">
      <button type="button" popoverTarget="menu-lain" className="relative block cursor-pointer rounded-full">
        <Avatar name={ownerName} />
        <span aria-hidden className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-tinta text-kertas">
          <Menu size={12} strokeWidth={2.75} />
        </span>
        <span className="sr-only">Menu lainnya</span>
      </button>
      <div
        id="menu-lain"
        popover="auto"
        className="fixed inset-auto top-16 right-3 max-h-[calc(100dvh-5rem)] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto bg-kertas p-2 text-tinta shadow-angkat motion-safe:open:animate-taruh"
      >
        <ul>
          {shown(OTHER, hidden).map(({ href, label, note, icon: Icon }) => (
            <li key={href}>
              <ConsoleLink
                href={href}
                aria-current={currentOf(href)}
                onClick={(event) => event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()}
                className="flex min-h-13 items-center gap-3.5 rounded-s px-3 py-1 hover:bg-air aria-[current]:bg-air"
              >
                <Icon size={20} strokeWidth={1.9} className="shrink-0" aria-hidden />
                <span className="leading-snug font-bold">
                  {label} <span className="block text-sm font-medium text-tinta-2">{note}</span>
                </span>
              </ConsoleLink>
            </li>
          ))}
        </ul>
        {children}
      </div>
    </div>
  );
}

const shown = (items: Item[], hidden: string[]) => items.filter(({ href }) => !hidden.includes(href));

// "page" untuk halaman yang terbuka, "true" untuk menu induk dari halaman rincian.
function useCurrent() {
  const pathname = usePathname();
  return (href: string) => (pathname === href ? "page" : pathname.startsWith(`${href}/`) ? "true" : undefined);
}

function Count({ href, waiting: { decisions, replies }, className }: { href: string; waiting: Waiting; className: string }) {
  const look = "grid place-items-center rounded-full leading-none font-extrabold tabular-nums";
  if (href === "/restu" && decisions > 0) {
    return (
      <span className={`${look} bg-tunggu-isi text-tinta ${className}`}>
        {decisions}
        <span className="sr-only"> menunggu keputusanmu</span>
      </span>
    );
  }
  if (href === "/percakapan" && replies > 0) {
    return (
      <span className={`${look} bg-kertas text-tinta ${className}`}>
        {replies}
        <span className="sr-only"> menunggu kamu</span>
      </span>
    );
  }
  return null;
}
