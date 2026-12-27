import { Logo } from "@/ui/logo";

export default function StatusLoading() {
  return (
    <main className="w-full px-5 pt-4 pb-16 lg:px-8">
      <Logo />
      <div className="mx-auto mt-8 w-full max-w-3xl md:mt-12">
        <h1 className="text-3xl font-extrabold">Status layanan</h1>
        <p role="status" className="mt-4 text-lg">
          Memeriksa layanan…
        </p>
        <div className="mt-6 h-80 bg-kertas/70 shadow-kertas motion-safe:animate-pulse" aria-hidden />
      </div>
    </main>
  );
}
