import { useLayoutEffect, type RefObject } from "react";

// Yang menggulung isi sisi pemilik: di layar lebar bagian tengahnya, di ponsel seluruhnya beserta judulnya.
export function scrollerOf(element: Element): Element {
  const parent = element.parentElement;
  if (!parent) return element;
  return /auto|scroll/.test(getComputedStyle(parent).overflowY) ? parent : scrollerOf(parent);
}

type Card = { top: number; height: number; room: number };

// Seberapa jauh digulung supaya sebuah kartu terlihat utuh: tidak sama sekali bila sudah muat, selain itu sampai kartunya di
// puncak. Kepala kartunya baru mengalah bila layarnya pendek sekali.
export const stopFor = ({ top, height, room }: Card): number => (top + height <= room ? 0 : Math.max(top, top + height - room));

// Yang harus utuh kepala dan kaki kartunya. Kakinya menempel di dasar, jadi yang dihitung tingginya, bukan letaknya.
function showWhole(part: Element, card: Element) {
  const board = scrollerOf(part);
  const topOf = (element: Element) => element.getBoundingClientRect().top - board.getBoundingClientRect().top + board.scrollTop;
  const pinned = [...card.querySelectorAll("[data-kepala], [data-kaki]")];
  const height = (pinned.length > 0 ? pinned : [card]).reduce((sum, element) => sum + element.getBoundingClientRect().height, 0);
  board.scrollTo({ top: stopFor({ top: topOf(card), height, room: board.clientHeight }) });
}

// Tiap kali key berganti, kartu pertama di mejanya diperlihatkan utuh. Tetap begitu selama ruangnya masih berubah, misalnya
// karena bilah di atas mejanya hilang saat tabnya dibuka, sampai pengunjung menyentuh mejanya sendiri.
export function useWholeCard(meja: RefObject<HTMLElement | null>, key: string | null) {
  useLayoutEffect(() => {
    const { current: part } = meja;
    if (!key || !part) return;
    const board = scrollerOf(part);
    const settle = () => {
      const card = part.querySelector("[data-kartu]");
      if (card) showWhole(part, card);
    };
    settle();
    const observer = new ResizeObserver(settle);
    observer.observe(board);
    const touched = new AbortController();
    for (const type of ["pointerdown", "wheel", "keydown"]) board.addEventListener(type, () => observer.disconnect(), { passive: true, signal: touched.signal });
    return () => {
      observer.disconnect();
      touched.abort();
    };
  }, [meja, key]);
}

// Sesudah kaki sebuah kartu berganti isi, misalnya mistarnya muncul. Di konsol yang menggulung halamannya, jadi yang dipakai
// jarak gulung bawaan isiannya: hasilnya false.
export function keepWhole(element: Element | null): boolean {
  const card = element?.closest("[data-kartu]"), part = card?.closest("[data-meja]");
  if (!card || !part) return false;
  showWhole(part, card);
  return true;
}
