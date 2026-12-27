import type { ReactNode } from "react";

// Potret orang di toko contoh, digambar sendiri di kotak 48×48. Yang tidak ada di sini tampil dengan inisialnya
// (src/ui/avatar.tsx).
export const FACES = new Map<string, ReactNode>([
  [
    "Sari Wulandari",
    <>
      <rect width="48" height="48" fill="#faddaf" />
      <path d="M12.5 21C12.5 11 17.5 7 24 7s11.5 4 11.5 14v17h-23z" fill="#3b241c" />
      <path d="M5 50c0-10 8-15 19-15s19 5 19 15z" fill="#8a5a9e" />
      <path d="M20 28h8v7.5c0 2-1.8 3.5-4 3.5s-4-1.5-4-3.5z" fill="#c98f6c" />
      <ellipse cx="24" cy="21.5" rx="8.3" ry="9.5" fill="#e5b08c" />
      <path d="M15.2 21.5C15 13 19 10 24 10s9 3 8.8 11.5c-3.3-1-6-3.5-7.3-6.5-1.7 3.3-5.5 6-10.3 6.5z" fill="#3b241c" />
    </>,
  ],
  [
    "Dimas Aryo",
    <>
      <rect width="48" height="48" fill="#cfe6ec" />
      <path d="M5 50c0-11 8-16 19-16s19 5 19 16z" fill="#de7c4c" />
      <path d="M20 27h8v7.5c0 2-1.8 3.5-4 3.5s-4-1.5-4-3.5z" fill="#b87d57" />
      <ellipse cx="24" cy="21" rx="8.8" ry="9.8" fill="#d49a72" />
      <circle cx="15.2" cy="22" r="2" fill="#d49a72" />
      <circle cx="32.8" cy="22" r="2" fill="#d49a72" />
      <path d="M14.6 20.5C13 11.5 18 7.5 24.5 7.5c6 0 10.5 4 9 13-.8-2.7-1.8-4.7-3.3-5.7-3.7 1.4-8.7 1-12-.8-1.7 1.3-2.8 3.5-3.6 6.5z" fill="#2b1b16" />
    </>,
  ],
  [
    "Yoga Pratama",
    <>
      <rect width="48" height="48" fill="#d9d3f0" />
      <path d="M5 50c0-11 8-16 19-16s19 5 19 16z" fill="#6a7c3e" />
      <path d="M20 27h8v7.5c0 2-1.8 3.5-4 3.5s-4-1.5-4-3.5z" fill="#a87450" />
      <ellipse cx="24" cy="21" rx="8.8" ry="9.8" fill="#c98f66" />
      <path d="M15.2 21c0 9 4 12 8.8 12s8.8-3 8.8-12c-1.2 3.5-3 4.8-5 4.8-1.4 0-2.4-.6-3.8-.6s-2.4.6-3.8.6c-2 0-3.8-1.3-5-4.8z" fill="#2b1b16" />
      <path d="M14.8 20C13.5 11 18 7.5 25 7.5c6 0 9.5 4 8.3 12.5-1-2.8-2-4.5-3.8-5.5-4 .4-9 .3-11.5-1-1.5 1.5-2.5 3.5-3.2 6.5z" fill="#2b1b16" />
    </>,
  ],
  [
    "Mbak Intan",
    <>
      <rect width="48" height="48" fill="#e3d8ef" />
      <path d="M24 5.5c-8.5 0-13 6-13 13.5 0 8-2.5 13-7 18V50h40V37c-4.5-5-7-10-7-18 0-7.5-4.5-13.5-13-13.5z" fill="#8e6bae" />
      <path d="M16 19.5c0 9 3.5 13 8 13s8-4 8-13-3.5-11-8-11-8 2-8 11z" fill="#e3af89" />
      <path d="M15 27c2 6 5 8.5 9 8.5s7-2.5 9-8.5c1 7-1.5 13-9 15-7.5-2-10-8-9-15z" fill="#7a589b" />
    </>,
  ],
  [
    "Bu Ratna",
    <>
      <rect width="48" height="48" fill="#d3e4c6" />
      <circle cx="24" cy="6.5" r="5.5" fill="#4b3b38" />
      <path d="M5 50c0-10 8-15 19-15s19 5 19 15z" fill="#b5506a" />
      <path d="m17 36 7 8 7-8" fill="none" stroke="#f3c5cf" strokeWidth="2.6" />
      <path d="M20 28h8v7c0 2-1.8 3.5-4 3.5S20 37 20 35z" fill="#c08c69" />
      <ellipse cx="24" cy="21.5" rx="8.8" ry="9.7" fill="#dda982" />
      <path d="M14.5 21C14 12 18 8.5 24 8.5s10 3.5 9.5 12.5c-1.6-4.2-4.7-6.8-9.5-6.8s-7.9 2.6-9.5 6.8z" fill="#4b3b38" />
      <g fill="none" stroke="#3a0f2a" strokeWidth="1.5"><circle cx="20.2" cy="22.5" r="3.1" />
      <circle cx="27.8" cy="22.5" r="3.1" />
      </g>
    </>,
  ],
  [
    "Fajar Nugroho",
    <>
      <rect width="48" height="48" fill="#fbd5c2" />
      <path d="M5 50c0-11 8-16 19-16s19 5 19 16z" fill="#3f7c86" />
      <path d="M20 27h8v7.5c0 2-1.8 3.5-4 3.5s-4-1.5-4-3.5z" fill="#9c6744" />
      <ellipse cx="24" cy="21.5" rx="8.6" ry="9.6" fill="#bc8259" />
      <circle cx="15.5" cy="22.5" r="1.9" fill="#bc8259" />
      <circle cx="32.5" cy="22.5" r="1.9" fill="#bc8259" />
      <g fill="#231512"><circle cx="16.5" cy="15" r="4" />
      <circle cx="20" cy="10.8" r="4.3" />
      <circle cx="25.5" cy="9.8" r="4.3" />
      <circle cx="30.2" cy="12.5" r="4.2" />
      <circle cx="32" cy="16.5" r="3" />
      <circle cx="24" cy="13.5" r="3.5" />
      </g>
    </>,
  ],
  [
    "Lia Kusuma",
    <>
      <rect width="48" height="48" fill="#f8c9d6" />
      <path d="M12 19.5C12 11 17 7 24 7s12 4 12 12.5c0 5 .5 8-1 11H13c-1.5-3-1-6-1-11z" fill="#51291b" />
      <path d="M5 50c0-10 8-15 19-15s19 5 19 15z" fill="#4a1636" />
      <path d="M20 28h8v7.5c0 2-1.8 3.5-4 3.5s-4-1.5-4-3.5z" fill="#d59e7e" />
      <ellipse cx="24" cy="21.5" rx="8.3" ry="9.3" fill="#efc0a0" />
      <path d="M15 20c0-7 4-9.5 9-9.5s9 2.5 9 9.5c-3-3.3-6-4-9-4s-6 .7-9 4z" fill="#51291b" />
    </>,
  ],
  [
    "Pembeli Iseng",
    <>
      <rect width="48" height="48" fill="#e0e3e9" />
      <path d="M5 50c0-10 6-14 11-16h16c5 2 11 6 11 16z" fill="#4a5160" />
      <path d="M24 5.5c-8 0-12 6-12 13.5 0 7 1 12 3.5 16h17c2.5-4 3.5-9 3.5-16 0-7.5-4-13.5-12-13.5z" fill="#5e6675" />
      <path d="M24 10.5c-5.2 0-7.6 4-7.6 9.5s2.4 11.5 7.6 11.5 7.6-6 7.6-11.5-2.4-9.5-7.6-9.5z" fill="#262b36" />
      <path d="M19 34v7M29 34v7" stroke="#e0e3e9" strokeWidth="1.7" strokeLinecap="round" />
    </>,
  ],
  [
    "Rina",
    <>
      <rect width="48" height="48" fill="#f3afc1" />
      <circle cx="33.5" cy="27" r="5" fill="#2a1712" />
      <path d="M5 50c0-10 8-15 19-15s19 5 19 15z" fill="#fff7f2" />
      <path d="M15 50V36.5l3-1L24 42l6-6.5 3 1V50z" fill="#5e1c43" />
      <path d="M20 28h8v7c0 2-1.8 3.5-4 3.5S20 37 20 35z" fill="#c68c68" />
      <ellipse cx="24" cy="21.5" rx="8.6" ry="9.6" fill="#e2ad88" />
      <path d="M14.7 23C13.5 12.5 18 8 24.5 8S34.8 12.5 33.3 23c-1-3.3-2-5.5-3.8-7-4 .7-8.5-.2-10.5-1.5-2 1.8-3.5 4.7-4.3 8.5z" fill="#2a1712" />
    </>,
  ],
]);
