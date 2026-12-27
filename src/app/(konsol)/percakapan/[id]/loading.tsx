import { Page } from "@/ui/console/page";

const GHOSTS = ["h-11 w-1/2 bg-kertas/60", "h-18 w-3/5 bg-kertas/60", "ml-auto h-24 w-3/5 bg-agen-lembut/60"];

export default function ChatLoading() {
  return (
    <Page title="Percakapan">
      <p role="status" className="sr-only">
        Membuka percakapan…
      </p>
      <div aria-hidden className="mt-3 grid grid-cols-1 gap-x-8 motion-safe:animate-pulse @2xl:grid-cols-[minmax(0,1fr)_21rem] @2xl:items-start">
        <div className="flex h-[calc(100dvh-10.25rem-var(--dasar-lekat))] min-h-100 flex-col justify-end gap-4 bg-meja-tua px-5 pb-24 max-sm:-mx-4 sm:rounded-m">
          {GHOSTS.map((look) => (
            <span key={look} className={`rounded-l ${look}`} />
          ))}
        </div>
        <div className="h-96 bg-kertas/60 @max-2xl:hidden" />
      </div>
    </Page>
  );
}
