import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";
import { Restu, type Mood } from "@/ui/art/restu";

const BASE_WIDTH = 0.82; // Lebar alas sosok Restu, sebagai bagian dari lebar gambarnya.
const FEET_AT = 0.955; // Letak kakinya, dihitung dari atas gambarnya.
const COVER = 1.04; // Alasnya sedikit lebih lebar dari bekas capnya.

type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;
export type Jump = { width: number; x: number; y: number; scale: number };

const feetOf = ({ left, top, width, height }: Box, at: number) => ({ x: left + width / 2, y: top + height * at });

// Dari mana sosok Restu melompat, dihitung dari bekas capnya: dari tempatnya berdiri di layar (figure), atau dari atas layar bila
// ia tidak sedang tampil. width: lebar gambarnya saat mengecap.
export function jumpFrom(figure: Box | undefined, mark: Box): Jump {
  const width = (mark.width * COVER) / BASE_WIDTH;
  const to = feetOf(mark, 1);
  if (!figure?.width) return { width, x: 0, y: -to.y, scale: 1 };
  const from = feetOf(figure, FEET_AT);
  return { width, x: from.x - to.x, y: from.y - to.y, scale: figure.width / width };
}

type Props = { jump: Jump; mood: Mood; paper: RefObject<Element | null>; onAnimationEnd: () => void };

// Alat capnya sosok Restu sendiri: badannya memang cap kayu. Digambar di atas seluruh layar, supaya tidak terpotong tepi panel
// tempat kertasnya. Selama ia di udara, sosok yang berdiri disembunyikan lewat data-alat-cap di globals.css.
export function StampTool({ jump, mood, paper, onAnimationEnd }: Props) {
  const spot = useRef<HTMLDivElement>(null);
  // Kertasnya bisa bergeser selagi ia melompat, misalnya karena layarnya digulung atau ucapannya bertambah sebaris.
  useLayoutEffect(() => {
    let frame = 0;
    const follow = () => {
      if (!spot.current || !paper.current) return;
      const { x, y } = feetOf(paper.current.getBoundingClientRect(), 1);
      spot.current.style.translate = `${x}px ${y}px`;
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [paper]);
  const path = { width: jump.width, "--asal-x": `${jump.x}px`, "--asal-y": `${jump.y}px`, "--asal-besar": jump.scale } as CSSProperties;
  return (
    <div aria-hidden data-alat-cap className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      <div ref={spot} className="absolute top-0 left-0">
        <span style={{ width: jump.width * BASE_WIDTH }} className="absolute aspect-[4] -translate-x-1/2 -translate-y-full animate-bayang rounded-m bg-tinta/60 blur-[7px]" />
        <div style={path} onAnimationEnd={onAnimationEnd} className="absolute aspect-[200/284] origin-[50%_95.5%] -translate-x-1/2 translate-y-[-95.5%] animate-hantam">
          <Restu mood={mood} className="h-full" />
        </div>
      </div>
    </div>
  );
}
