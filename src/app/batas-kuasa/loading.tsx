import { Logo } from "@/ui/logo";

export default function MandateLoading() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-3">
      <Logo />
      <p role="status" className="mt-4 text-lg font-semibold">
        Membuka Batas Kuasa…
      </p>
    </main>
  );
}
