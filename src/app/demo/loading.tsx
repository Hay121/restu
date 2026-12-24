import { Logo } from "@/ui/logo";

// Bentuknya sama dengan panggung yang akan muncul: satu panel di ponsel, tiga di layar lebar.
export default function DemoLoading() {
  return (
    <main className="mx-auto w-full max-w-[90rem] px-5 pt-3 pb-16">
      <Logo />
      <p role="status" className="mt-4 text-lg font-semibold">
        Membuka toko demo…
      </p>
      <div className="mt-4 grid gap-4 motion-safe:animate-pulse lg:grid-cols-3" aria-hidden>
        <div className="h-[75dvh] rounded-l bg-garis" />
        <div className="h-[75dvh] rounded-l bg-garis max-lg:hidden" />
        <div className="h-[75dvh] rounded-l bg-garis max-lg:hidden" />
      </div>
    </main>
  );
}
