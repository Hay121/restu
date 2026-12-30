import { House, Menu, Presentation, RotateCcw, SlidersHorizontal, Swords, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { useResetDemo } from "@/ui/reset-demo-button";
import { keepUnits } from "@/ui/unbroken";

type Props = {
  about: string; // Toko mana yang dibuka, dan sampai kapan.
  isShared: boolean;
  isPresenting: boolean;
  onExtras: () => void;
};

const ROW = "flex min-h-12 w-full cursor-pointer items-center gap-3.5 rounded-s px-3 text-left font-semibold hover:bg-air";

const closeMenu = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();

const Item = ({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) => (
  <>
    <Icon size={20} strokeWidth={1.9} className="shrink-0" aria-hidden /> {children}
  </>
);

// Semua jalan lain dari Panggung, supaya layarnya sendiri hanya berisi ceritanya. Buka, tutup, dan letaknya di bawah tombolnya
// dikerjakan peramban.
export function StageMenu({ about, isShared, isPresenting, onExtras }: Props) {
  const reset = useResetDemo(isShared);
  return (
    <>
      <button type="button" popoverTarget="menu-panggung" className="tombol tombol-polos tombol-kecil w-11 shrink-0 px-0 [anchor-name:--menu-panggung]">
        <Menu size={20} strokeWidth={2.2} aria-hidden /> <span className="sr-only">Menu</span>
      </button>
      <div id="menu-panggung" popover="auto" className="fixed inset-auto top-24 right-3.5 w-68 max-w-[calc(100vw-1.75rem)] bg-kertas p-2 text-tinta shadow-angkat [position-anchor:--menu-panggung] motion-safe:open:animate-taruh supports-[top:anchor(bottom)]:top-[calc(anchor(bottom)+0.5rem)] lg:supports-[right:anchor(right)]:right-[anchor(right)]">
        <ul>
          <li>
            <button
              type="button"
              onClick={(event) => {
                closeMenu(event);
                onExtras();
              }}
              className={ROW}
            >
              <Item icon={Swords}>Percobaan lain</Item>
            </button>
          </li>
          <li>
            <Link href="/beranda" prefetch={false} onClick={closeMenu} className={ROW}>
              <Item icon={House}>Buka Beranda</Item>
            </Link>
          </li>
          <li>
            <Link href="/batas-kuasa" prefetch={false} onClick={closeMenu} className={ROW}>
              <Item icon={SlidersHorizontal}>Atur Batas Kuasa</Item>
            </Link>
          </li>
          <li>
            <Link href={isPresenting ? "/demo" : "/demo?presentasi=1"} replace scroll={false} prefetch={false} onClick={closeMenu} className={ROW}>
              <Item icon={Presentation}>{isPresenting ? "Matikan" : "Nyalakan"} Mode Presentasi</Item>
            </Link>
          </li>
          <li>
            <button
              type="button"
              onClick={(event) => {
                closeMenu(event);
                reset.ask();
              }}
              className={ROW}
            >
              <Item icon={RotateCcw}>Kembalikan ke awal</Item>
            </button>
          </li>
        </ul>
        <p className="mt-1 border-t-[1.5px] border-garis px-3 pt-2 pb-1 text-xs text-tinta-2">{keepUnits(about)}</p>
      </div>
      {reset.question}
    </>
  );
}
