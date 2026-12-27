export default function BillLoading() {
  return (
    <main className="mx-auto w-full max-w-md px-5 pt-8 pb-16">
      <p role="status" className="text-lg font-bold">
        Membuka tagihan…
      </p>
      <div aria-hidden className="mt-5 h-96 bg-salinan shadow-kertas motion-safe:animate-pulse" />
    </main>
  );
}
