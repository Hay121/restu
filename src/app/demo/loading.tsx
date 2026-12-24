import { Logo } from "@/ui/logo";

export default function DemoLoading() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-4 pb-16">
      <Logo />
      <p role="status" className="mt-6 text-2xl font-bold">
        Membuka toko demo…
      </p>
      <div className="mt-8 grid gap-8 motion-safe:animate-pulse lg:grid-cols-2" aria-hidden>
        <div className="h-96 rounded-m bg-garis" />
        <div className="h-96 rounded-m bg-garis" />
      </div>
    </main>
  );
}
