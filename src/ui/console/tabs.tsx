import { ConsoleLink } from "./link";

type Tab = { href: string; label: string; isCurrent: boolean };

// Pilihan yang mengganti isi halaman lewat alamatnya, jadi tombol Kembali dan tautan yang disalin tetap benar.
export const Tabs = ({ label, tabs }: { label: string; tabs: Tab[] }) => (
  <nav aria-label={label} className="mt-3">
    <ul className="flex w-fit max-w-full flex-wrap gap-1 rounded-m bg-tinta/12 p-1">
      {tabs.map(({ href, label: text, isCurrent }) => (
        <li key={href} className="grow">
          <ConsoleLink
            href={href}
            aria-current={isCurrent ? "page" : undefined}
            className="flex min-h-11 items-center justify-center rounded-[7px] px-2.5 text-center text-sm font-semibold sm:px-4 sm:text-base not-aria-[current]:hover:bg-kertas/35 aria-[current]:bg-kertas aria-[current]:font-extrabold aria-[current]:shadow-kertas"
          >
            {text}
          </ConsoleLink>
        </li>
      ))}
    </ul>
  </nav>
);
