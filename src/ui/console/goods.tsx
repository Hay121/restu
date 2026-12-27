import type { CSSProperties } from "react";
import { kindOf, ProductArt } from "@/ui/art/product-art";

export type Goods = { name: string; qty: number };

// Batas gambar tiap barang di kanvasnya yang 64 satuan: kiri, atas, kanan, bawah. Kantong kopi memakai yang bawaan.
type Edges = [left: number, top: number, right: number, bottom: number];
const POUCH: Edges = [11.4, 5, 52.6, 57];
const EDGES: Record<string, Edges> = {
  drip: [10, 10.5, 54, 55],
  coldbrew: [20, 5, 44, 59],
  gula: [20.5, 8, 43.5, 57],
  keripik: [13, 9, 51, 54.6],
  hampers: [7, 6.5, 57, 56],
  seduh: [13, 14, 57.5, 57],
  saring: [8, 12, 56, 54.4],
  tumbler: [17.5, 7, 46.5, 57.8],
  paket: [8, 10, 56, 55],
};

const em = (units: number) => `${units / 64}em`;

// Satu barang tanpa ruang kosong di sekelilingnya, jadi ia berdiri tepat di atas papannya dan rapat dengan tetangganya.
// Besarnya mengikuti ukuran huruf: 1em sama dengan sisi kanvasnya. Yang di belakang tetap terlihat selebar --tampak, dan
// bayangan tipis di kirinya memisahkan barang yang warnanya sama.
function StandingItem({ name }: { name: string }) {
  const [left, top, right, bottom] = EDGES[kindOf(name)] ?? POUCH;
  const style = { width: em(right - left), height: em(bottom - top), "--lebar": em(right - left) } as CSSProperties;
  return (
    <span className="block shrink-0 not-first:-ml-[max(0em,var(--lebar)-var(--tampak,0.34em))] not-first:drop-shadow-[-0.025em_0_0_rgb(12_42_38/0.4)]" style={style}>
      <span className="block" style={{ translate: `${em(-left)} ${em(-top)}` }}>
        <ProductArt name={name} className="size-[1em]" />
      </span>
    </span>
  );
}

// Barang yang berjajar sebanyak yang dipesan, sampai batasnya. Hiasan saja: banyaknya selalu ditulis di dekatnya.
export const GoodsRow = ({ goods, most, className }: { goods: Goods[]; most: number; className: string }) => (
  <span aria-hidden className={`flex items-end ${className}`}>
    {pickItems(goods, most).map((name, index) => (
      <StandingItem key={index} name={name} />
    ))}
  </span>
);

// Tiap jenis barang tampil sekali dulu, lalu sisa tempatnya diisi menurut banyaknya.
export function pickItems(goods: Goods[], most: number): string[] {
  const shown = goods.slice(0, most).map((item) => ({ ...item, times: 1 }));
  for (let left = most - shown.length; left > 0; left -= 1) {
    const next = shown.filter(({ qty, times }) => times < qty).sort((a, b) => a.times - b.times)[0];
    if (!next) break;
    next.times += 1;
  }
  return shown.flatMap(({ name, times }) => Array<string>(times).fill(name));
}

// Kebalikan dari tulisan isi pesanan di daftarnya: "2 Kopi Halimun, 1 Keripik Talas". Koma di dalam nama barang aman, karena
// tiap barang selalu didahului banyaknya.
export const readGoods = (text: string): Goods[] =>
  text.split(/, (?=\d+ )/).flatMap((part) => {
    const [, qty, name] = /^(\d+) (.+)$/.exec(part) ?? [];
    return qty && name ? [{ name, qty: Number(qty) }] : [];
  });
