import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { ConsoleLink } from "./link";

type PageProps = {
  title: string;
  back?: { href: string; label: string }; // Dari halaman rincian ke daftarnya.
  lead?: ReactNode; // Di kiri judulnya, misalnya wajah pelanggannya. Keterangan di action lalu ikut di samping atau di bawah judulnya.
  action?: ReactNode; // Di seberang judulnya.
  note?: ReactNode; // Di bawah judul.
  isNarrow?: boolean; // Untuk halaman yang dibaca atau diisi, bukan yang dipindai.
  children: ReactNode;
};

// Judul dan lebar yang sama untuk semua halaman konsol. Judulnya ditulis langsung di atas meja, isinya di atas kertas.
// @container: kolom di dalamnya (kelas @2xl, @3xl) mengikuti lebar tempatnya, bukan lebar layar, jadi tetap benar di samping
// menu dan saat hurufnya dibesarkan.
export const Page = ({ title, back, lead, action, note, isNarrow = false, children }: PageProps) => (
  <main id="isi" tabIndex={-1} className={`@container w-full px-4 pb-14 outline-none sm:px-5 lg:px-9 ${isNarrow ? "max-w-[56rem]" : "max-w-[80rem]"} ${back ? "" : "pt-2 lg:pt-3"}`}>
    {back && (
      <ConsoleLink href={back.href} className="-ml-1.5 inline-flex min-h-11 items-center gap-1 pr-2 font-semibold underline-offset-4 hover:underline">
        <ChevronLeft size={20} strokeWidth={2} aria-hidden /> {back.label}
      </ConsoleLink>
    )}
    <div className="flex flex-wrap items-center gap-x-3">
      {lead}
      <div className={`flex min-w-0 grow basis-40 flex-wrap items-center gap-x-6 ${lead ? "gap-y-1" : "justify-between gap-y-2"}`}>
        <h1 className="text-xl font-extrabold tracking-[-0.03em] @3xs:text-2xl @3xl:text-3xl">{title}</h1>
        {action}
      </div>
    </div>
    {note && <div className="mt-1 max-w-[42rem]">{note}</div>}
    {children}
  </main>
);

// Satu bagian halaman dengan judulnya. id: bila ada tautan yang mengantar ke sini. order: kelas urutannya, bila di ponsel
// letaknya lain.
export const Section = ({ title, id, order = "", action, children }: { title: string; id?: string; order?: string; action?: ReactNode; children: ReactNode }) => (
  <section id={id} className={`min-w-0 ${order}`}>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 className="text-xl font-extrabold">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

type EmptyProps = { text: string; scene?: (props: { className: string }) => ReactNode; children?: ReactNode };

// Keadaan kosong: apa artinya, dan apa yang bisa dilakukan berikutnya. scene: gambar dari src/ui/art/scenes.tsx, yang
// tergeletak langsung di atas meja.
export const EmptyState = ({ text, scene: Scene, children }: EmptyProps) => (
  <div className={`mt-4 flex max-w-xl flex-col items-start gap-3 ${Scene ? "py-4" : ""}`}>
    {Scene && <Scene className="h-36 max-w-full" />}
    <p className="text-lg font-semibold">{text}</p>
    {children}
  </div>
);

// Selama halamannya dibaca. Judulnya sudah benar, jadi letak isinya tidak melompat.
export const PageSkeleton = ({ title, back }: Pick<PageProps, "title" | "back">) => (
  <Page title={title} back={back}>
    <p role="status" className="sr-only">
      Membuka {title}…
    </p>
    <div aria-hidden className="mt-4 grid gap-5 @3xl:grid-cols-3">
      {["h-64", "h-52", "h-60"].map((height) => (
        <div key={height} className={`bg-kertas/70 shadow-kertas motion-safe:animate-pulse ${height}`}>
          <div className="m-5 h-5 w-2/3 rounded-s bg-garis" />
          <div className="mx-5 h-4 w-1/2 rounded-s bg-garis/70" />
        </div>
      ))}
    </div>
  </Page>
);
