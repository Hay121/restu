import { Logo } from "./logo";

// Satu pesan dan satu jalan keluar: keadaan kosong, galat, dan halaman yang tidak ada.
export function MessagePage({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <main className="@container mx-auto w-full max-w-6xl px-5 pt-4 pb-16">
      <Logo />
      <div className="mt-8 max-w-xl md:mt-16">
        <h1 className="text-2xl font-bold @max-3xs:text-xl">{title}</h1>
        <p className="mt-4 mb-8 text-lg text-tinta-2">{text}</p>
        {children}
      </div>
    </main>
  );
}
