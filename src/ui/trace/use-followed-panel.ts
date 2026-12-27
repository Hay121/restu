import { useEffect, useRef, useState } from "react";
import type { Trace } from "@/agent/trace/read";

const NEAR_END_PX = 64; // Isi di atasnya bisa menyusut satu atau dua baris, dan peramban ikut menggeser gulungannya.
const HEAD_SHARE = 0.4; // Bagian panel yang boleh dipakai kepala Jejak yang diam.
const FEED_PX = 24; // Kertasnya maju selubang demi selubang, seperti di mesin cetaknya.
const FEED_MS = 34;

// Panel mengikuti langkah terbaru selama ujung run itu masih di layar. Pengunjung yang sedang membaca bagian lain tidak
// ditarik; isBehind memberi tahu bahwa langkah terbarunya ada di bawah. Yang digulung panelnya, bukan halaman.
// isHeadTall: kepala run itu terlalu tinggi untuk didiamkan, karena rencananya panjang atau layarnya pendek.
// isTechnical: menyalakannya memanjangkan semua langkah, jadi panel yang sedang di ujungnya dibawa ke ujung yang baru.
export function useFollowedPanel(latest: Trace | undefined, isTechnical: boolean) {
  const runId = latest?.id, content = latest && contentOf(latest);
  const panel = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [isBehind, setBehind] = useState(false);
  const [isHeadTall, setHeadTall] = useState(false);
  // Isi yang sudah ada saat halaman dibuka tidak digulung.
  const seen = useRef<{ runId?: string; isTechnical: boolean; isHeadTall: boolean; end: number; bottom: number }>({ runId, isTechnical, isHeadTall, end: Infinity, bottom: 0 });

  useEffect(() => {
    const box = panel.current, run = newest.current;
    if (!box || !run) return;
    const isNew = runId !== seen.current.runId;
    const before = box.scrollTop;
    const wasAtEnd = before > seen.current.end - NEAR_END_PX && before < seen.current.bottom;
    const end = isNew ? 0 : endOf(box, run);
    // Hanya langkah baru yang mencetak kertasnya maju. Kepala yang berganti ringkas menggeser langkahnya tanpa menambah apa pun.
    const isPrinting = !isNew && wasAtEnd && isTechnical === seen.current.isTechnical && isHeadTall === seen.current.isHeadTall;
    if (isPrinting && end < before && !isCalm()) box.scrollTo({ top: end, behavior: "smooth" });
    else if (isNew || wasAtEnd) box.scrollTop = end;
    if (isPrinting) feed(run, box.scrollTop - before);
    seen.current = { runId, isTechnical, isHeadTall, end, bottom: run.offsetTop + run.offsetHeight };
  }, [runId, content, isHeadTall, isTechnical]);

  useEffect(() => {
    const box = panel.current, run = newest.current;
    if (!box || !run) return;
    const look = () => {
      setBehind(box.scrollTop < endOf(box, run) - NEAR_END_PX);
      setHeadTall((head.current?.offsetHeight ?? 0) > box.clientHeight * HEAD_SHARE);
    };
    const observer = new ResizeObserver(look);
    observer.observe(run);
    observer.observe(box);
    box.addEventListener("scroll", look, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", look);
    };
  }, [runId]);

  const goToNewest = () => {
    const box = panel.current, run = newest.current;
    if (box && run) box.scrollTo({ top: endOf(box, run), behavior: isCalm() ? "auto" : "smooth" });
    box?.focus({ preventScroll: true }); // Tombolnya hilang sesudah ditekan, jadi fokusnya pindah ke isinya.
  };
  return { panel, newest, head, isBehind, isHeadTall, goToNewest };
}

// Berubah setiap kali tulisannya bertambah: langkah baru, hasilnya, keputusan aturannya, atau keputusan pemilik.
const contentOf = ({ status, events }: Trace) =>
  [status, ...events.map((event) => (event.kind === "tool" ? [event.id, event.state, event.decision?.kind, event.approval?.status] : event.id))].join();

// Ujung run itu, atau langkah yang dilarang aturan bila run-nya sudah selesai: itu yang harus terbaca, bukan balasan sesudahnya.
function endOf(box: HTMLElement, run: HTMLElement): number {
  const end = Math.max(0, run.offsetTop + run.offsetHeight - box.clientHeight);
  const denied = run.querySelector<HTMLElement>("[data-denied]");
  const head = run.querySelector<HTMLElement>("[data-pinned]")?.offsetHeight ?? 0;
  return denied ? Math.max(0, Math.min(end, topOf(denied, run) - head)) : end;
}

// offsetTop dihitung dari induk terdekat yang punya letak sendiri, dan langkahnya punya itu selama kertasnya bergerak.
function topOf(element: HTMLElement, run: HTMLElement): number {
  let top = 0;
  for (let node: Element | null = element; node instanceof HTMLElement && node !== run.offsetParent; node = node.offsetParent) top += node.offsetTop;
  return top;
}

const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Gulungannya sudah di tempat yang baru; ini hanya memperlihatkan kertasnya naik ke sana. Kepalanya tetap diam.
function feed(run: HTMLElement, distance: number) {
  if (distance < 1 || isCalm()) return;
  const lines = Math.min(12, Math.ceil(distance / FEED_PX));
  run.querySelector("[data-steps]")?.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], { duration: lines * FEED_MS, easing: `steps(${lines}, end)` });
}
