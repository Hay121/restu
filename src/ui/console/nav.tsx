"use client";

import { Footprints, House, ListChecks, MessageCircle, MonitorPlay, Package, ReceiptText, ScrollText, Settings, ShieldCheck, SlidersHorizontal, Stamp, Users, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { ConsoleLink } from "./link";

type Item = { href: string; label: string; shortLabel?: string; icon: LucideIcon };

// Yang dibuka tiap hari (PRD §7.4). Di ponsel kelimanya menjadi navigasi bawah, sisanya di menu profil.
const DAILY: Item[] = [
  { href: "/beranda", label: "Beranda", icon: House },
  { href: "/restu", label: "Restu", icon: Stamp },
  { href: "/percakapan", label: "Percakapan", shortLabel: "Chat", icon: MessageCircle },
  { href: "/pesanan", label: "Pesanan", icon: ReceiptText },
  { href: "/misi", label: "Misi", icon: ListChecks },
];
const OTHER: Item[] = [
  { href: "/jejak", label: "Jejak", icon: Footprints },
  { href: "/batas-kuasa", label: "Batas Kuasa", icon: SlidersHorizontal },
  { href: "/katalog", label: "Katalog", icon: Package },
  { href: "/pelanggan", label: "Pelanggan", icon: Users },
  { href: "/audit", label: "Audit", icon: ScrollText },
  { href: "/uji-batas", label: "Uji Batas", icon: ShieldCheck },
  { href: "/pengaturan", label: "Pengaturan", icon: Settings },
  { href: "/demo", label: "Panggung Demo", icon: MonitorPlay },
];

// Yang menunggu pemilik, menurut menunya.
export type Waiting = { decisions: number; replies: number };

// hidden: alamat menu yang fiturnya dimatikan.
export function SideNav({ waiting, hidden }: { waiting: Waiting; hidden: string[] }) {
  const currentOf = useCurrent();
  const link = "flex min-h-11 items-center gap-3 rounded-m px-3 hover:bg-manual-lembut aria-[current]:bg-permukaan aria-[current]:font-bold aria-[current]:shadow-kartu";
  return (
    <nav aria-label="Menu" className="grid gap-4">
      {[DAILY, OTHER].map((items, index) => (
        <ul key={index} className="grid gap-0.5 not-first:border-t not-first:border-garis not-first:pt-4">
          {shown(items, hidden).map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <ConsoleLink href={href} aria-current={currentOf(href)} className={link}>
                <Icon size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
                <span className="grow">{label}</span>
                <Count href={href} waiting={waiting} className="text-xs" />
              </ConsoleLink>
            </li>
          ))}
        </ul>
      ))}
    </nav>
  );
}

// Tingginya tetap 64 px dan hurufnya mengikuti lebar layar, jadi kelima menunya selalu muat walau huruf peramban dibesarkan.
export function BottomNav({ waiting }: { waiting: Waiting }) {
  const currentOf = useCurrent();
  return (
    <nav aria-label="Menu utama" className="sticky bottom-0 z-20 mt-auto border-t border-garis bg-permukaan pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid grid-cols-5">
        {DAILY.map(({ href, label, shortLabel, icon: Icon }) => (
          <li key={href}>
            <ConsoleLink
              href={href}
              aria-current={currentOf(href)}
              className="flex h-[64px] flex-col items-center justify-center gap-[4px] border-t-3 border-transparent text-[min(0.75rem,3.4vw)] text-tinta-2 -outline-offset-3 aria-[current]:border-tinta aria-[current]:font-bold aria-[current]:text-tinta"
            >
              {shortLabel ?? label}
              <span className="relative order-first">
                <Icon size={20} strokeWidth={1.75} aria-hidden />
                <Count href={href} waiting={waiting} className="absolute top-[-4px] left-[18px]" />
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
      <button type="button" popoverTarget="menu-lain" className="grid size-11 cursor-pointer place-items-center rounded-full bg-tinta font-bold text-kertas">
        <span aria-hidden>{ownerName.charAt(0)}</span>
        <span className="sr-only">Menu lainnya</span>
      </button>
      <div
        id="menu-lain"
        popover="auto"
        className="fixed inset-auto top-16 right-3 max-h-[calc(100dvh-5rem)] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-m border border-garis bg-permukaan p-2 text-tinta shadow-kartu"
      >
        <ul>
          {shown(OTHER, hidden).map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <ConsoleLink
                href={href}
                aria-current={currentOf(href)}
                onClick={(event) => event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()}
                className="flex min-h-11 items-center gap-3 rounded-s px-3 hover:bg-manual-lembut aria-[current]:font-bold"
              >
                <Icon size={20} strokeWidth={1.75} className="shrink-0" aria-hidden /> {label}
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

function Count({ href, waiting: { decisions, replies }, className = "" }: { href: string; waiting: Waiting; className?: string }) {
  const look = "rounded-s px-[0.5em] font-bold tabular-nums";
  if (href === "/restu" && decisions > 0) {
    return (
      <span className={`${look} bg-tunggu-isi text-tinta ${className}`}>
        {decisions} <span className="sr-only">menunggu keputusanmu</span>
      </span>
    );
  }
  if (href === "/percakapan" && replies > 0) {
    return (
      <span className={`${look} bg-manual text-permukaan ${className}`}>
        {replies} <span className="sr-only">menunggu kamu</span>
      </span>
    );
  }
  return null;
}
