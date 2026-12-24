import { ConsoleLink } from "./link";

type Tab = { href: string; label: string; isCurrent: boolean };

// Pilihan yang mengganti isi halaman lewat alamatnya, jadi tombol Kembali dan tautan yang disalin tetap benar.
export const Tabs = ({ label, tabs }: { label: string; tabs: Tab[] }) => (
  <nav aria-label={label} className="mt-4">
    <ul className="flex w-fit max-w-full flex-wrap gap-1 rounded-m bg-manual-lembut p-1">
      {tabs.map(({ href, label: text, isCurrent }) => (
        <li key={href} className="grow">
          <ConsoleLink
            href={href}
            aria-current={isCurrent ? "page" : undefined}
            className="flex min-h-11 items-center justify-center rounded-s px-2 text-center text-sm font-semibold text-tinta-2 sm:px-4 sm:text-base hover:text-tinta aria-[current]:bg-permukaan aria-[current]:text-tinta"
          >
            {text}
          </ConsoleLink>
        </li>
      ))}
    </ul>
  </nav>
);
