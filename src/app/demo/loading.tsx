import { Logo } from "@/ui/logo";

// Bentuknya sama dengan panggung yang akan muncul: ponsel, nota, dan kertas sambungnya. Di layar sempit cukup obrolannya.
export default function DemoLoading() {
  return (
    <main className="mx-auto flex h-dvh w-full max-w-[90rem] flex-col px-5 pt-2 lg:max-h-240 lg:min-h-160 lg:px-7 lg:pt-3 lg:pb-5">
      <div className="flex items-center gap-5">
        <Logo />
        <p role="status" className="flex min-h-13 flex-1 items-center bg-kertas px-5 font-extrabold shadow-kertas lg:min-h-[4.125rem]">
          Membuka toko demo…
        </p>
      </div>
      <div aria-hidden className="grid min-h-0 flex-1 gap-x-6 pt-3 motion-safe:animate-pulse lg:grid-cols-[16rem_minmax(0,1fr)_17.5rem] lg:pt-14.5 xl:grid-cols-[minmax(19.75rem,0.9fr)_minmax(0,1.35fr)_minmax(22.25rem,1fr)] xl:gap-x-11.5">
        <div className="flex flex-col overflow-hidden bg-air max-lg:-mx-5 max-lg:rounded-t-[1.375rem] lg:rounded-[2.5rem] lg:bg-tinta lg:p-2.5 lg:pt-15">
          <div className="h-15 shrink-0 bg-kertas lg:rounded-t-[1.25rem]" />
          <div className="flex-1 bg-air lg:rounded-b-[1.875rem]" />
        </div>
        <div className="h-3/5 bg-kertas shadow-kertas max-lg:hidden" />
        <div className="kertas-sambung shadow-kertas max-lg:hidden" />
      </div>
    </main>
  );
}
