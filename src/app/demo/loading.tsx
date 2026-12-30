import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import { Logo } from "@/ui/logo";

// Bentuknya sama dengan panggung yang akan muncul: karcis ceritanya, ponsel pelanggan, dan Restu di atas kertasnya, jadi di layar
// lebar Restu tidak berpindah tempat. Di layar sempit ia berdiri di tengah obrolannya.
export default function DemoLoading() {
  return (
    <main data-panggung className="mx-auto flex h-dvh w-full max-w-[90rem] flex-col px-5 lg:max-h-272 lg:min-h-160 lg:px-7 lg:pb-5">
      <div className="flex shrink-0 flex-wrap items-center gap-2 pt-2 pb-2 max-lg:-mx-1.5 lg:flex-nowrap lg:gap-3 lg:pt-3 lg:pb-1.5">
        <Logo />
        <div aria-hidden className="h-13 bg-kertas shadow-kertas max-lg:order-last max-lg:w-full lg:mx-auto lg:w-full lg:max-w-170" />
        <div aria-hidden className="h-12 w-36.5 shrink-0 max-lg:ml-auto" />
      </div>
      <div className="relative min-h-0 flex-1 max-lg:-mx-5 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-x-6 xl:grid-cols-[minmax(18.5rem,0.8fr)_minmax(0,1fr)_minmax(0,1.25fr)] xl:gap-x-9">
        <div aria-hidden className="flex h-full flex-col pt-20.5 motion-safe:animate-pulse lg:pt-34.5">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[1.375rem] bg-air lg:rounded-[2.5rem] lg:bg-tinta lg:p-2.5">
            <div className="h-14 shrink-0 bg-kertas lg:rounded-t-[1.875rem]" />
            <div className="flex-1 bg-air lg:rounded-b-[1.875rem]" />
          </div>
        </div>
        <div className="max-lg:absolute max-lg:inset-0 max-lg:flex max-lg:items-center max-lg:justify-center lg:pt-13">
          <div className="flex items-end gap-3.5">
            <Restu mood="happy" className="h-28" />
            <Bubble className="mb-6 px-4 py-2.5">
              <p role="status" className="leading-snug font-bold">
                Sebentar, kubuka tokomu.
              </p>
            </Bubble>
          </div>
          <div aria-hidden className="h-24 bg-arsip shadow-kertas motion-safe:animate-pulse max-lg:hidden" />
        </div>
      </div>
    </main>
  );
}
