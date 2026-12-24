// Selembar nota: tepi bawahnya bergerigi seperti kertas kasir. Geriginya memotong apa pun yang melekat pada kertasnya,
// jadi bayangannya ditaruh di pembungkusnya.
export const Note = ({ children }: { children: React.ReactNode }) => (
  <div className="[filter:drop-shadow(0_1px_1.5px_rgb(27_36_51/0.2))]">
    <div className="tepi-nota rounded-t-s bg-permukaan px-4 pt-4 pb-7">{children}</div>
  </div>
);

type LineProps = { label: string; detail?: React.ReactNode; isMain?: boolean; children: React.ReactNode };

// Satu baris nota, dengan titik-titik dari namanya ke isinya. Isinya turun ke baris berikut bila tidak muat.
export const NoteLine = ({ label, detail, isMain = false, children }: LineProps) => (
  <div className={`flex flex-wrap items-baseline gap-x-2 ${isMain ? "font-bold" : ""}`}>
    <dt className="flex min-w-0 flex-1 basis-28 items-baseline gap-2 after:min-w-3 after:flex-1 after:border-b-2 after:border-dotted after:border-garis-kuat/60">{label}</dt>
    <dd className={`ml-auto tabular-nums ${isMain ? "" : "font-semibold"}`}>{children}</dd>
    {detail && <dd className="basis-full text-sm font-normal text-tinta-2">{detail}</dd>}
  </div>
);
