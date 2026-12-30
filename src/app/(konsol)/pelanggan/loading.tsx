import { Page } from "@/ui/console/page";

// Daftarnya sudah berbentuk selama isinya dibaca: wajah di kiri, nama dan belanjanya di kanan.
export default function CustomersLoading() {
  return (
    <Page title="Pelanggan" back={{ href: "/percakapan", label: "Percakapan" }}>
      <p role="status" className="sr-only">
        Membuka pelanggan…
      </p>
      <div aria-hidden className="mt-11 bg-kertas/70 shadow-kertas motion-safe:animate-pulse">
        {[1, 2, 3, 4, 5, 6].map((number) => (
          <div key={number} className="flex items-center gap-5 px-5 py-3.5">
            <span className="size-13 shrink-0 rounded-full bg-garis" />
            <span className="h-4 w-36 rounded-s bg-garis" />
            <span className="ml-auto h-4 w-20 rounded-s bg-garis/70" />
          </div>
        ))}
      </div>
    </Page>
  );
}
