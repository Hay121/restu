import { ChevronLeft } from "lucide-react";
import { ConsoleLink } from "./link";

type PageProps = {
  title: string;
  back?: { href: string; label: string }; // Dari halaman rincian ke daftarnya.
  action?: React.ReactNode; // Di seberang tautan kembali.
  note?: React.ReactNode; // Di bawah judul.
  children: React.ReactNode;
};

// Judul dan lebar yang sama untuk semua halaman konsol. @container: kolom di dalamnya (kelas @2xl, @3xl) mengikuti lebar
// tempatnya, bukan lebar layar, jadi tetap benar di samping menu dan saat hurufnya dibesarkan.
export const Page = ({ title, back, action, note, children }: PageProps) => (
  <main id="isi" tabIndex={-1} className={`@container mx-auto w-full max-w-5xl px-5 pb-12 outline-none lg:px-8 ${back ? "pt-2 lg:pt-3" : "pt-5 lg:pt-7"}`}>
    {back && (
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <ConsoleLink href={back.href} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-tinta-2 underline-offset-4 hover:underline">
          <ChevronLeft size={20} strokeWidth={1.75} aria-hidden /> {back.label}
        </ConsoleLink>
        {action}
      </div>
    )}
    <h1 className="text-xl font-bold @3xs:text-2xl">{title}</h1>
    {note}
    {children}
  </main>
);

// Satu bagian halaman dengan judulnya. order: kelas urutannya, bila di ponsel letaknya lain.
export const Section = ({ title, order = "", children }: { title: string; order?: string; children: React.ReactNode }) => (
  <section className={`min-w-0 ${order}`}>
    <h2 className="text-lg font-bold">{title}</h2>
    {children}
  </section>
);

// Keadaan kosong: apa artinya, dan apa yang bisa dilakukan berikutnya.
export const EmptyState = ({ text, children }: { text: string; children?: React.ReactNode }) => (
  <div className="mt-4 rounded-m border border-dashed border-garis-kuat px-4 py-5">
    <p className="max-w-xl text-tinta-2">{text}</p>
    {children}
  </div>
);

// Selama halamannya dibaca. Judulnya sudah benar, jadi letak isinya tidak melompat.
export const PageSkeleton = ({ title, back }: Pick<PageProps, "title" | "back">) => (
  <Page title={title} back={back}>
    <p role="status" className="mt-3 text-tinta-2">
      Membuka {title}…
    </p>
    <div aria-hidden className="mt-4 grid gap-3 motion-safe:animate-pulse">
      <div className="h-28 rounded-m bg-garis" />
      <div className="h-16 rounded-m bg-garis" />
      <div className="h-16 rounded-m bg-garis" />
    </div>
  </Page>
);
