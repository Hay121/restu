import { Page } from "@/ui/console/page";

// Barisnya setinggi baris sungguhan, jadi letak isinya tidak melompat.
export default function TracesLoading() {
  return (
    <Page title="Jejak">
      <p role="status" className="sr-only">
        Membuka Jejak…
      </p>
      <div aria-hidden className="mt-28 bg-kertas/70 shadow-kertas motion-safe:animate-pulse">
        {["w-56", "w-44", "w-64", "w-48", "w-60"].map((width) => (
          <div key={width} className="flex h-18 items-center gap-3.5 px-5 not-first:border-t-[1.5px] not-first:border-garis">
            <span className="size-11 rounded-full bg-garis" />
            <span className={`h-5 max-w-[60%] rounded-s bg-garis ${width}`} />
          </div>
        ))}
      </div>
    </Page>
  );
}
