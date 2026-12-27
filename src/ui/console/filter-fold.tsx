"use client";

import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  fields: string; // Isian yang sedang dipakai. Begitu berganti, formulirnya terlipat lagi dan isian lamanya terhapus.
  address: string; // Seluruh saringannya, juga yang dipilih di luar formulirnya.
  label: ReactNode;
  children: ReactNode;
};

// Formulir saringan yang terlipat di balik satu tombol.
export function FilterFold({ fields, address, label, children }: Props) {
  const button = useRef<HTMLElement>(null);
  const shown = useRef(address);
  // Terapkan dan Hapus saringan hilang begitu ditekan, jadi fokusnya dipindahkan ke sini. Saat halamannya baru dibuka tidak.
  useEffect(() => {
    if (shown.current === address) return;
    shown.current = address;
    if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, [address]);
  return (
    <details key={fields} className="grow open:basis-full">
      <summary ref={button} className="tombol tombol-polos tombol-kecil w-full list-none [&::-webkit-details-marker]:hidden">
        {label}
      </summary>
      {children}
    </details>
  );
}
