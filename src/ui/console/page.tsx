import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { ConsoleLink } from "./link";

type PageProps = {
  title: string;
  back?: { href: string; label: string }; // Dari halaman rincian ke daftarnya.
  lead?: ReactNode; // Di kiri judulnya, misalnya wajah pelanggannya. Keterangan di action lalu ikut di samping atau di bawah judulnya.
  action?: ReactNode; // Di seberang judulnya.
  note?: ReactNode; // Di bawah judul.
  children: ReactNode;
};

// Judul dan lebar yang sama untuk semua halaman konsol. Judulnya ditulis langsung di atas meja, isinya di atas kertas.
// @container: kolom di dalamnya (kelas @2xl, @3xl) mengikuti lebar tempatnya, bukan lebar layar, jadi tetap benar di samping
// menu dan saat hurufnya dibesarkan.
export const Page = ({ title, back, lead, action, note, children }: PageProps) => (
  <main id="isi" tabIndex={-1} className={`@container w-full max-w-[80rem] px-4 pb-14 outline-none sm:px-5 lg:px-9 ${back ? "" : "pt-2 lg:pt-3"}`}>
    {back && (
      <ConsoleLink href={back.href} className="-ml-1.5 inline-flex min-h-11 items-center gap-1 pr-2 font-semibold underline-offset-4 hover:underline">
        <ChevronLeft size={20} strokeWidth={2} aria-hidden /> {back.label}
      </ConsoleLink>
    )}
    <div className="flex flex-wrap items-center gap-x-3">
      {lead}
      {/* Setinggi tombolnya, ada atau tidak, supaya rangka muatnya tidak melompat. */}
      <div className={`flex min-h-11 min-w-0 grow basis-40 flex-wrap items-center gap-x-6 ${lead ? "gap-y-1" : "justify-between gap-y-2"}`}>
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

type EmptyProps = { text: string; scene?: (props: { className: string }) => ReactNode; isTextFirst?: boolean; children?: ReactNode };

// Keadaan kosong: apa artinya, dan apa yang bisa dilakukan berikutnya. scene: gambar dari src/ui/art/scenes.tsx, yang
// tergeletak langsung di atas meja. isTextFirst: di ponsel gambarnya di bawah kalimatnya, untuk halaman yang tempat
// kosongnya baru mulai di dekat dasar layar.
export const EmptyState = ({ text, scene: Scene, isTextFirst = false, children }: EmptyProps) => (
  <div className={`mt-4 flex max-w-xl flex-col items-start gap-3 ${!Scene ? "" : isTextFirst ? "max-sm:mt-0 sm:py-4" : "py-4"}`}>
    {Scene && <Scene className={`h-36 max-w-full ${isTextFirst ? "max-sm:order-last" : ""}`} />}
    <p className="text-lg font-semibold">{text}</p>
    {children}
  </div>
);
