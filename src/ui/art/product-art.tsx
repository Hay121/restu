import type { ReactNode } from "react";

// Gambar barang buatan sendiri, dipilih dari nama barangnya. Nama yang belum dikenal mendapat kardus paket, jadi barang baru
// tidak pernah tampil tanpa gambar.
const KINDS: [pattern: RegExp, kind: string][] = [
  [/halimun/i, "halimun"],
  [/puntang/i, "puntang"],
  [/gayo/i, "gayo"],
  [/drip/i, "drip"],
  [/cold ?brew/i, "coldbrew"],
  [/gula|madu|sirup/i, "gula"],
  [/keripik/i, "keripik"],
  [/hampers|kado/i, "hampers"],
  [/seduh|v60/i, "seduh"],
  [/saring/i, "saring"],
  [/tumbler/i, "tumbler"],
  [/kopi/i, "robusta"],
];

export const kindOf = (name: string) => KINDS.find(([pattern]) => pattern.test(name))?.[1] ?? "paket";

export const ProductArt = ({ name, className }: { name: string; className: string }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden>
    {ART[kindOf(name)]}
  </svg>
);

// Kantong kopi yang sama bentuknya, dibedakan warna dan gambar labelnya.
const Pouch = ({ body, shade, label, children }: { body: string; shade: string; label: string; children: ReactNode }) => (
  <>
    <path d="M15 9.5h34l3.6 43.2a4 4 0 0 1-4 4.3H15.4a4 4 0 0 1-4-4.3z" fill={body} />
    <path d="M41 9.5h8l3.6 43.2a4 4 0 0 1-4 4.3h-6.4c2.4-14 1.6-32-1.2-47.5z" fill={shade} />
    <path d="M15 6.5A1.5 1.5 0 0 1 16.5 5h31A1.5 1.5 0 0 1 49 6.5V13H15z" fill={shade} />
    <path d="M15 10.2h34" stroke={body} strokeDasharray="1.5 1.5" />
    <circle cx="32" cy="18.5" r="2.1" fill={shade} />
    <path d="M17.2 25h29.6l1.5 22.5H15.7z" fill={label} />
    {children}
  </>
);

const Mountains = ({ near, far, sun }: { near: string; far: string; sun: string }) => (
  <>
    <path d="M16.2 42l7-9.5 4.6 5.6 6-8.6 7.2 9 2.6-3 4.2 5.3.5 6.7H15.7z" fill={near} />
    <path d="M16 45.2c5-3 9 1 14-1s10-2 18-.2l.3 3.5H15.7z" fill={far} />
    <circle cx="40.5" cy="29.6" r="2" fill={sun} />
  </>
);

const ART: Record<string, ReactNode> = {
  halimun: (
    <Pouch body="#3f6f73" shade="#2f575b" label="#eef4f1">
      <Mountains near="#3f6f73" far="#a9c6c2" sun="#e9b44c" />
    </Pouch>
  ),
  puntang: (
    <Pouch body="#7b4a63" shade="#613850" label="#f8efe9">
      <path d="M27 40c0-6 3-9 9-11" stroke="#6f7f45" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <path d="M36 29c3-2.5 7-1.5 8 .5-2.5 2-6 2-8-.5z" fill="#6f7f45" />
      <circle cx="26.5" cy="40.5" r="4" fill="#c2584c" />
      <circle cx="34" cy="38.5" r="4" fill="#a8433d" />
    </Pouch>
  ),
  gayo: (
    <Pouch body="#b0683a" shade="#8f512a" label="#fbf1df">
      <Mountains near="#8f512a" far="#e3bd8f" sun="#f2cf73" />
    </Pouch>
  ),
  robusta: (
    <Pouch body="#4a3a33" shade="#362924" label="#f3e6d3">
      <g transform="translate(32 36.2)">
        <ellipse rx="5" ry="7.2" transform="rotate(28)" fill="#5f4335" />
        <path d="M-2.8 5.6C-.5 2.5-.5-2 2.9-5.7" stroke="#d8b48f" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      </g>
    </Pouch>
  ),
  drip: (
    <>
      <path d="M10 22.5 32 15l22 7.5V52a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" fill="#8f512a" />
      <path d="M10 22.5h44V52a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" fill="#c98a4b" />
      <path d="M44 22.5h10V52a3 3 0 0 1-3 3h-7z" fill="#b0743a" />
      <path d="M17 10.5h20l1.8 20H15.2z" fill="#fdf6ea" />
      <path d="M31 10.5h6l1.8 20H32z" fill="#eadfcb" />
      <path d="M19.5 14.5h15l.7 8H18.8z" fill="#4a3a33" />
      <path d="M10 28.5h44V52a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" fill="#c98a4b" />
      <path d="M44 28.5h10V52a3 3 0 0 1-3 3h-7z" fill="#b0743a" />
      <path d="M17 35h20v13H17z" fill="#fdf6ea" />
      <path d="M22 39.5h8.5v2.7a3.3 3.3 0 0 1-3.3 3.3h-1.9a3.3 3.3 0 0 1-3.3-3.3z" fill="#4a3a33" />
      <path d="M30.5 40.3h1.3a1.6 1.6 0 0 1 0 3.2h-1.6" stroke="#4a3a33" strokeWidth="1.1" fill="none" />
    </>
  ),
  coldbrew: (
    <>
      <path d="M26 5h12v4.5H26z" fill="#1f2a37" />
      <path d="M27 9.5h10v6.2c0 2 7 4.3 7 10.3v29a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4V26c0-6 7-8.3 7-10.3z" fill="#d9e6ea" />
      <path d="M20 27.5h24V55a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4z" fill="#4a3127" />
      <path d="M38 27.5h6V55a4 4 0 0 1-4 4h-2z" fill="#38241c" />
      <path d="M20 33.5h24V49H20z" fill="#f4f8f8" />
      <path d="M32 36.2c2.7 3 4.2 5 4.2 7a4.2 4.2 0 0 1-8.4 0c0-2 1.5-4 4.2-7z" fill="#4d8794" />
      <path d="M23 20.5c-.8 1.3-1.2 2.6-1.2 4.2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  ),
  gula: (
    <>
      <path d="M25.5 8h13v6h-13z" fill="#6b3f22" />
      <path d="M27 14h10v4.5c0 1.7 6.5 3.5 6.5 9.5v25a4 4 0 0 1-4 4h-15a4 4 0 0 1-4-4V28c0-6 6.5-7.8 6.5-9.5z" fill="#b8651f" />
      <path d="M37 18.5c0 1.7 6.5 3.5 6.5 9.5v25a4 4 0 0 1-4 4H37c1.5-11 1.5-27 0-38.5z" fill="#96501a" />
      <path d="M20.5 32h23v16h-23z" fill="#fdf3dc" />
      <path d="M32 45v-7.5m0 0c-3.5-.2-5-1.8-5.3-4.2 3 .1 4.9 1.4 5.3 4.2zm0 0c3.5-.2 5-1.8 5.3-4.2-3 .1-4.9 1.4-5.3 4.2z" fill="#6f7f45" stroke="#6f7f45" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M23.5 24.5c.5-1.3 1.3-2.2 2.3-3" stroke="#e8a35a" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  ),
  keripik: (
    <>
      <path d="M13 9c6 1.8 32 1.8 38 0-1.7 8-1.7 38 0 46-6-1.8-32-1.8-38 0 1.7-8 1.7-38 0-46z" fill="#8a6fa8" />
      <path d="M42 10c4-.2 7-.5 9-1-1.7 8-1.7 38 0 46-2-.6-5-.9-9-1.1 1.6-12 1.6-32 0-43.9z" fill="#735990" />
      <path d="M13.3 12.3c7 1.5 30.4 1.5 37.4 0M13.3 51.7c7-1.5 30.4-1.5 37.4 0" stroke="#fff" strokeOpacity=".45" strokeWidth="1" fill="none" />
      <ellipse cx="27.5" cy="34" rx="9.5" ry="8" fill="#f1e4cd" />
      <ellipse cx="36.5" cy="39" rx="8.5" ry="7" fill="#e6d3b3" />
      <path d="M22.5 32l2 1m3-3.5 1 1.5m1.5 4.5 2-.5m-6 3 1.5-1m9-2 1 1.5m3 0 1.5-1m-5 5 1.5-1" stroke="#8a6fa8" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M20 19h24v4.5H20z" fill="#fff" fillOpacity=".92" />
    </>
  ),
  hampers: (
    <>
      <path d="M9 27h46v25a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" fill="#c9793f" />
      <path d="M42 27h13v25a4 4 0 0 1-4 4h-9z" fill="#ad6330" />
      <path d="M7 20.5a2 2 0 0 1 2-2h46a2 2 0 0 1 2 2V28H7z" fill="#dd9152" />
      <path d="M42 18.5h13a2 2 0 0 1 2 2V28H42z" fill="#c67d41" />
      <path d="M27.5 18.5h9V56h-9z" fill="#f7ead6" />
      <path d="M7 28h50v1.6H7z" fill="#8f512a" fillOpacity=".35" />
      <path d="M32 18.5c-8 .5-13.5-1.5-13.5-6 0-5.5 9.5-6 13.5 6zM32 18.5c8 .5 13.5-1.5 13.5-6 0-5.5-9.5-6-13.5 6z" fill="#f7ead6" />
      <path d="M32 18.5c-4.5-.5-9-2-9-5 0-3 6.5-1.5 9 5zM32 18.5c4.5-.5 9-2 9-5 0-3-6.5-1.5-9 5z" fill="#ddc7a4" />
      <circle cx="32" cy="18" r="3" fill="#fffaf0" />
    </>
  ),
  seduh: (
    <>
      <path d="M13 14h38l-3 3.5-9.5 14h-13L16 17.5z" fill="#f4efe6" />
      <path d="M40 14h11l-3 3.5-9.5 14H35z" fill="#ddd3c2" />
      <path d="M17.5 14h29c-3 5-7.5 7-14.5 7s-11.5-2-14.5-7z" fill="#4a3127" />
      <path d="M23 31.5h18V35H23z" fill="#c7b9a2" />
      <path d="M51 17c5-1 7 1.5 6 4.5s-5 5-9 4.5" stroke="#ddd3c2" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M21 36.5h22c0 4 5 7 5 14a6 6 0 0 1-6 6.5H22a6 6 0 0 1-6-6.5c0-7 5-10 5-14z" fill="#d9e6ea" />
      <path d="M16.5 47.5c4-1.5 9 1.5 15.5 0s11.5-1 15.5 0c.3 1 .5 2 .5 3a6 6 0 0 1-6 6.5H22a6 6 0 0 1-6-6.5c0-1 .2-2 .5-3z" fill="#5f4335" />
      <path d="M32 36v8" stroke="#5f4335" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="3 2.5" />
    </>
  ),
  saring: (
    <>
      <path d="M8 22h40L36 52.5a3 3 0 0 1-2.8 1.9H22.8a3 3 0 0 1-2.8-1.9z" fill="#cbb594" />
      <path d="M12 17h40L40 47.5a3 3 0 0 1-2.8 1.9H26.8a3 3 0 0 1-2.8-1.9z" fill="#e3d3b8" />
      <path d="M16 12h40L44 42.5a3 3 0 0 1-2.8 1.9H30.8a3 3 0 0 1-2.8-1.9z" fill="#f8f1e3" />
      <path d="M44 12h12L44 42.5a3 3 0 0 1-2.8 1.9H37z" fill="#ebdfca" />
      <path d="M21 14.5l8.5 24M27 14.5l5.5 24M33 14.5l2.5 24" stroke="#d8c8ab" strokeWidth="1.1" strokeLinecap="round" />
    </>
  ),
  tumbler: (
    <>
      <path d="M20 10a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v4H20z" fill="#2c3a4b" />
      <path d="M36.5 7H41a3 3 0 0 1 3 3v4h-6z" fill="#1f2a37" />
      <path d="M17.5 14h29v4.5h-29z" fill="#41546b" />
      <path d="M19 18.5h26l-2.5 36a3.5 3.5 0 0 1-3.5 3.3H25a3.5 3.5 0 0 1-3.5-3.3z" fill="#6b88a3" />
      <path d="M38.5 18.5H45l-2.5 36a3.5 3.5 0 0 1-3.5 3.3h-3c1.8-12 2.5-27 2.5-39.3z" fill="#557089" />
      <path d="M20 33h24l-.9 13H20.9z" fill="#eef3f6" />
      <path d="M29 36.5v2m3-3v3m3-2v2M27.5 42c1.5-1.2 3 1.2 4.5 0s3 1.2 4.5 0" stroke="#557089" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </>
  ),
  paket: (
    <>
      <path d="M8 20h48v31a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#c9a273" />
      <path d="M44 20h12v31a4 4 0 0 1-4 4h-8z" fill="#b38c5e" />
      <path d="M12 10h40l4 10H8z" fill="#dcbb91" />
      <path d="M27 10h10l1.5 10v11h-13V20z" fill="#f2e2c8" />
      <path d="M14 43h12M14 47.5h8" stroke="#8c6a42" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
};
