import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

const BASE_WIDTH = 0.82; // Lebar alas sosok Restu, sebagai bagian dari lebar gambarnya.
const FEET_AT = 0.955; // Letak kakinya, dihitung dari atas gambarnya.

// Lompatan sosok Restu ke tempat capnya: sejauh apa, setinggi apa, dan sebesar apa supaya alasnya selebar capnya. Diukur
// sebelum layarnya digambar, lalu dipakai keyframes mengecap di globals.css.
export function useJump(isStamping: boolean) {
  const figure = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState<CSSProperties>();

  useLayoutEffect(() => {
    if (!isStamping || !figure.current || !stamp.current) return;
    const from = figure.current.getBoundingClientRect();
    const to = stamp.current.getBoundingClientRect();
    const scale = (to.width * 1.04) / (from.width * BASE_WIDTH);
    setPath({
      "--lompat-x": `${to.left + to.width / 2 - (from.left + from.width / 2)}px`,
      "--lompat-y": `${to.top + to.height / 2 - (from.top + from.height * FEET_AT)}px`,
      "--lompat-naik": `${Math.max(70, 60 * scale)}px`,
      "--lompat-besar": scale,
    } as CSSProperties);
  }, [isStamping]);

  return { figure, stamp, path };
}
