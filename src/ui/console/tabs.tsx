import { ConsoleLink } from "./link";

type Tab = { href: string; label: string; total?: number; isCurrent: boolean };

// Pilihan yang mengganti isi halaman lewat alamatnya, jadi tombol Kembali dan tautan yang disalin tetap benar. Di ponsel,
// jumlahnya di atas tulisannya, supaya kelima pilihannya muat sebaris. Di layar lebar, pilihannya turun ke baris berikutnya
// bila huruf peramban diperbesar.
export const Tabs = ({ label, tabs }: { label: string; tabs: Tab[] }) => (
  <nav aria-label={label} className="mt-3">
    <ul className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-m bg-tinta/12 p-1 @min-[20rem]:max-sm:flex-nowrap @min-[20rem]:max-sm:w-full sm:gap-1">
      {tabs.map(({ href, label: text, total, isCurrent }) => (
        <li key={href} className="grow">
          <ConsoleLink
            href={href}
            aria-current={isCurrent ? "page" : undefined}
            className={`flex min-h-11 justify-center gap-x-1.5 rounded-[7px] text-center font-semibold not-aria-[current]:hover:bg-kertas/35 aria-[current]:bg-kertas aria-[current]:font-extrabold aria-[current]:shadow-kertas sm:items-center sm:px-4 sm:text-base ${total === undefined ? "items-center px-2.5 text-sm" : "h-full flex-col-reverse items-center justify-end px-1 py-1.5 text-xs leading-tight sm:flex-row sm:justify-center sm:py-0"}`}
          >
            {text}
            {total !== undefined && <span className="text-base leading-tight font-extrabold sm:font-[inherit]"> {total}</span>}
          </ConsoleLink>
        </li>
      ))}
    </ul>
  </nav>
);
