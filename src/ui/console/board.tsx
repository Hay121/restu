import type { ReactNode } from "react";

// Kisi tempat kartu dan kertas berjajar: satu kolom di ponsel, tiga di laptop. Tepinya selebar layar dan memotong yang
// keluar ke samping, karena alat capnya terangkat sampai ke luar kolom terakhir.
export const Board = ({ children }: { children: ReactNode }) => (
  <div className="-mx-4 mt-3 grid grid-cols-1 gap-x-7 gap-y-9 overflow-x-clip px-4 sm:-mx-5 sm:mt-5 sm:px-5 lg:-mx-9 lg:px-9 @2xl:grid-cols-2 @4xl:grid-cols-3">{children}</div>
);
