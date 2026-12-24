// Judul dan lebar yang sama untuk semua halaman konsol.
export const Page = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <main id="isi" tabIndex={-1} className="mx-auto w-full max-w-5xl scroll-mt-20 px-5 pt-5 pb-12 outline-none lg:px-8 lg:pt-7">
    <h1 className="text-2xl font-bold">{title}</h1>
    {children}
  </main>
);

// Keadaan kosong: apa artinya, dan apa yang bisa dilakukan berikutnya.
export const EmptyState = ({ text, children }: { text: string; children?: React.ReactNode }) => (
  <div className="mt-4 rounded-m border border-dashed border-garis-kuat px-4 py-5">
    <p className="max-w-xl text-tinta-2">{text}</p>
    {children}
  </div>
);

// Selama halamannya dibaca. Judulnya sudah benar, jadi letak isinya tidak melompat.
export const PageSkeleton = ({ title }: { title: string }) => (
  <Page title={title}>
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
