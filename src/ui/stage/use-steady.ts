import { useEffect, type RefObject } from "react";

// Selama yang dilihat pengunjung ada di bawah bagian ini, isinya yang berganti panjang tidak ikut menggesernya. Peramban hanya
// menjaga sebagian kasusnya, dan Safari tidak sama sekali.
export function useSteady(panel: RefObject<HTMLElement | null>, above: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const { current: board } = panel, { current: part } = above;
    if (!board || !part) return;
    const edge = () => part.getBoundingClientRect().bottom - board.getBoundingClientRect().top; // Batasnya dari puncak panel.
    let kept: number | null = null;
    const remember = () => {
      kept = board.scrollTop > 0 && edge() < board.clientHeight / 2 ? edge() : null;
    };
    const observer = new ResizeObserver(() => {
      if (kept !== null) board.scrollTop += edge() - kept;
    });
    observer.observe(part);
    board.addEventListener("scroll", remember, { passive: true });
    return () => {
      observer.disconnect();
      board.removeEventListener("scroll", remember);
    };
  }, [panel, above]);
}
