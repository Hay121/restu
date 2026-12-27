import { House, Menu, SlidersHorizontal, Store } from "lucide-react";
import Link from "next/link";
import type { MouseEvent } from "react";

const LINKS = [
  { href: "/beranda", label: "Buka Beranda", icon: House },
  { href: "/batas-kuasa", label: "Atur Batas Kuasa", icon: SlidersHorizontal },
  { href: "#isi-toko", label: "Lihat isi toko", icon: Store },
];

const close = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();

// Jalan yang di laptop muat di bilah atas. Buka, tutup, dan letaknya di bawah tombolnya dikerjakan peramban.
export const StageMenu = ({ className }: { className: string }) => (
  <div className={className}>
    <button type="button" popoverTarget="menu-panggung" className="tombol tombol-polos tombol-kecil w-11 px-0 [anchor-name:--menu-panggung]">
      <Menu size={20} strokeWidth={2.2} aria-hidden /> <span className="sr-only">Menu lainnya</span>
    </button>
    <ul id="menu-panggung" popover="auto" className="fixed inset-auto top-24 right-3.5 w-64 max-w-[calc(100vw-1.75rem)] bg-kertas p-2 text-tinta shadow-angkat [position-anchor:--menu-panggung] motion-safe:open:animate-taruh supports-[top:anchor(bottom)]:top-[calc(anchor(bottom)+0.5rem)]">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link href={href} prefetch={false} onClick={close} className="flex min-h-12 items-center gap-3.5 rounded-s px-3 font-semibold hover:bg-air">
            <Icon size={20} strokeWidth={1.9} className="shrink-0" aria-hidden /> {label}
          </Link>
        </li>
      ))}
    </ul>
  </div>
);
