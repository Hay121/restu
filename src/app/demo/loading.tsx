import { Restu } from "@/ui/art/restu";
import { Bubble } from "@/ui/bubble";
import { Logo } from "@/ui/logo";

// Bentuknya sama dengan panggung yang akan muncul: karcis, ponsel, nota, dan kertas sambungnya. Di layar sempit cukup
// obrolannya. Restu menyambut di atasnya.
export default function DemoLoading() {
  return (
    <main data-panggung className="mx-auto flex h-dvh w-full max-w-[90rem] flex-col px-5 pt-2 lg:max-h-240 lg:min-h-160 lg:px-7 lg:pt-3 lg:pb-5">
      <div className="flex min-h-11 shrink-0 items-center gap-5 lg:min-h-[4.125rem]">
        <Logo />
        <div aria-hidden className="h-[4.125rem] flex-1 bg-kertas shadow-kertas max-lg:hidden" />
      </div>
      <div aria-hidden className="mt-2 h-[4.375rem] shrink-0 bg-kertas shadow-kertas max-lg:-mx-1.5 lg:hidden" />
      <div className="relative min-h-0 flex-1 pt-3 lg:pt-14.5">
        <div aria-hidden className="grid h-full gap-x-6 motion-safe:animate-pulse lg:grid-cols-[16rem_minmax(0,1fr)_17.5rem] xl:grid-cols-[minmax(19.75rem,0.9fr)_minmax(0,1.35fr)_minmax(22.25rem,1fr)] xl:gap-x-11.5">
          <div className="flex flex-col overflow-hidden bg-air max-lg:-mx-5 max-lg:rounded-t-[1.375rem] lg:rounded-[2.5rem] lg:bg-tinta lg:p-2.5 lg:pt-15">
            <div className="h-15 shrink-0 bg-kertas lg:rounded-t-[1.25rem]" />
            <div className="flex-1 bg-air lg:rounded-b-[1.875rem]" />
          </div>
          <div className="h-3/5 bg-kertas shadow-kertas max-lg:hidden" />
          <div className="kertas-sambung shadow-kertas max-lg:hidden" />
        </div>
        <div className="absolute inset-0 flex items-center justify-center gap-4 pb-[15%]">
          <Restu mood="happy" className="h-28 lg:h-36" />
          <Bubble className="mb-8 px-5 py-3">
            <p role="status" className="text-lg leading-snug font-bold">
              Sebentar, kubuka tokomu.
            </p>
          </Bubble>
        </div>
      </div>
    </main>
  );
}
