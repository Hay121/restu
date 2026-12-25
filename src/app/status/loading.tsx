import { Logo } from "@/ui/logo";

export default function StatusLoading() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-4 pb-16">
      <Logo />
      <div className="mt-8 max-w-3xl md:mt-16">
        <h1 className="text-2xl font-bold">Status layanan</h1>
        <p role="status" className="mt-4 text-lg">
          Memeriksa layanan…
        </p>
        <div className="mt-8 h-72 rounded-m bg-garis motion-safe:animate-pulse" aria-hidden />
      </div>
    </main>
  );
}
