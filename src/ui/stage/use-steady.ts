import { useEffect, type RefObject } from "react";
import { scrollerOf } from "./scroller";

// Selama yang dilihat pengunjung ada di bawah bagian ini, isinya yang berganti panjang tidak ikut menggesernya. Peramban hanya
// menjaga sebagian kasusnya, dan Safari tidak sama sekali.
export function useSteady(above: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const { current: part } = above;
    const desk = part?.closest("section");
    if (!part || !desk) return;
    const edge = () => part.getBoundingClientRect().bottom - scrollerOf(part).getBoundingClientRect().top; // Batasnya dari puncak panel.
    let kept: number | null = null;
    const remember = () => {
      const { scrollTop, clientHeight } = scrollerOf(part);
      kept = scrollTop > 0 && edge() < clientHeight / 2 ? edge() : null;
    };
    const observer = new ResizeObserver(() => {
      if (kept !== null) scrollerOf(part).scrollTop += edge() - kept;
    });
    observer.observe(part);
    // capture: yang menggulung bisa mejanya sendiri atau bagian tengahnya, tergantung lebar layarnya.
    desk.addEventListener("scroll", remember, { passive: true, capture: true });
    return () => {
      observer.disconnect();
      desk.removeEventListener("scroll", remember, { capture: true });
    };
  }, [above]);
}
