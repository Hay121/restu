import { Page } from "@/ui/console/page";

// Bentuk kotak masuknya sudah terlihat selama isinya dibaca: wajah dan balon di kiri, selembar kertas di kanan.
export default function ChatsLoading() {
  return (
    <Page title="Percakapan">
      <p role="status" className="sr-only">
        Membuka percakapan…
      </p>
      <div aria-hidden className="mt-14 grid grid-cols-1 gap-x-10 gap-y-10 motion-safe:animate-pulse @3xl:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)] @3xl:items-start">
        <div className="grid grid-cols-1 gap-x-8 gap-y-7 @3xl:grid-cols-2">
          {[1, 2, 3, 4].map((number) => (
            <div key={number} className="flex gap-3">
              <span className="size-13 shrink-0 rounded-full bg-meja-tua" />
              <span className="mt-7 h-24 grow rounded-l rounded-tl-none bg-kertas/60" />
            </div>
          ))}
        </div>
        <div className="h-52 bg-kertas/60" />
      </div>
    </Page>
  );
}
