import { StoreEmblem } from "@/ui/art/scenes";
import { ResetDemoButton } from "@/ui/reset-demo-button";
import { keepUnits } from "@/ui/unbroken";

type Props = { storeName: string; about: string; isShared: boolean };

// Kepala bagian di bawah panggung: toko mana yang sedang dibuka, sampai kapan, dan jalan mengulang dari awal.
export const StoreStrip = ({ storeName, about, isShared }: Props) => (
  <header id="isi-toko" className="flex flex-wrap items-center gap-x-4 gap-y-3 pt-8 lg:scroll-mt-5 lg:pt-4">
    <StoreEmblem className="size-14 shrink-0 max-[22rem]:hidden" />
    <div className="min-w-0 grow basis-56">
      <h2 className="text-xl leading-tight font-extrabold lg:text-2xl">Isi toko {storeName}</h2>
      <p className="text-sm font-semibold wrap-anywhere">{keepUnits(about)}</p>
    </div>
    <ResetDemoButton isShared={isShared} />
  </header>
);
