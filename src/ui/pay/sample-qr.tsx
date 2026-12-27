// Gambar QR contoh. Isinya bukan tagihan: bila dipindai, yang terbaca hanya "SIMULASI Restu. Bukan pembayaran sungguhan."
// Tiap persegi hitam digambar sebagai satu deret. Pinggirannya empat kotak kosong, sesuai aturan kode QR.
export const SampleQr = ({ className }: { className: string }) => (
  <svg viewBox="-4 -4 41 41" className={className} role="img" aria-label="Kode QR contoh. Tidak bisa dipakai membayar." shapeRendering="crispEdges">
    <path fill="#fff" d="M-4-4h41v41h-41z" />
    <path fill="currentColor" d={MODULES} />
  </svg>
);

const MODULES =
  "M0 0h7v1h-7zM10 0h1v1h-1zM15 0h1v1h-1zM18 0h3v1h-3zM23 0h1v1h-1zM26 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM9 1h1v1h-1zM12 1h1v1h-1zM15 1h1v1h-1zM17 1h1v1h-1zM21 1h3v" +
  "1h-3zM26 1h1v1h-1zM32 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM9 2h1v1h-1zM14 2h1v1h-1zM16 2h2v1h-2zM19 2h2v1h-2zM23 2h1v1h-1zM26 2h1v1h-1zM28 2h3v1h-3zM32" +
  " 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM9 3h3v1h-3zM13 3h1v1h-1zM15 3h1v1h-1zM17 3h1v1h-1zM21 3h1v1h-1zM23 3h1v1h-1zM26 3h1v1h-1zM28 3h3v1h-3zM32 3h1v1h-" +
  "1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM9 4h3v1h-3zM13 4h1v1h-1zM16 4h1v1h-1zM19 4h1v1h-1zM22 4h1v1h-1zM26 4h1v1h-1zM28 4h3v1h-3zM32 4h1v1h-1zM0 5h1v1h-1zM6 5h1v" +
  "1h-1zM8 5h1v1h-1zM14 5h1v1h-1zM20 5h4v1h-4zM26 5h1v1h-1zM32 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM2" +
  "0 6h1v1h-1zM22 6h1v1h-1zM24 6h1v1h-1zM26 6h7v1h-7zM12 7h1v1h-1zM17 7h1v1h-1zM19 7h3v1h-3zM24 7h1v1h-1zM0 8h1v1h-1zM3 8h1v1h-1zM5 8h2v1h-2zM8 8h1v1h-1zM10 8h7v1h" +
  "-7zM19 8h1v1h-1zM21 8h2v1h-2zM25 8h1v1h-1zM27 8h1v1h-1zM2 9h3v1h-3zM7 9h2v1h-2zM16 9h1v1h-1zM18 9h1v1h-1zM20 9h1v1h-1zM24 9h2v1h-2zM29 9h2v1h-2zM32 9h1v1h-1zM3 " +
  "10h1v1h-1zM6 10h1v1h-1zM8 10h1v1h-1zM10 10h1v1h-1zM16 10h2v1h-2zM19 10h1v1h-1zM21 10h2v1h-2zM26 10h5v1h-5zM32 10h1v1h-1zM0 11h2v1h-2zM4 11h2v1h-2zM7 11h2v1h-2zM" +
  "10 11h1v1h-1zM14 11h2v1h-2zM17 11h1v1h-1zM19 11h2v1h-2zM23 11h1v1h-1zM26 11h2v1h-2zM29 11h1v1h-1zM31 11h2v1h-2zM1 12h1v1h-1zM6 12h1v1h-1zM8 12h2v1h-2zM12 12h1v1" +
  "h-1zM15 12h1v1h-1zM24 12h4v1h-4zM30 12h1v1h-1zM32 12h1v1h-1zM0 13h5v1h-5zM8 13h5v1h-5zM15 13h3v1h-3zM22 13h2v1h-2zM26 13h1v1h-1zM28 13h2v1h-2zM1 14h1v1h-1zM3 14" +
  "h5v1h-5zM9 14h1v1h-1zM12 14h1v1h-1zM17 14h2v1h-2zM20 14h2v1h-2zM23 14h2v1h-2zM26 14h2v1h-2zM31 14h1v1h-1zM1 15h2v1h-2zM4 15h1v1h-1zM9 15h1v1h-1zM11 15h1v1h-1zM1" +
  "5 15h1v1h-1zM17 15h1v1h-1zM19 15h1v1h-1zM21 15h1v1h-1zM24 15h1v1h-1zM32 15h1v1h-1zM0 16h1v1h-1zM2 16h1v1h-1zM4 16h1v1h-1zM6 16h1v1h-1zM8 16h1v1h-1zM10 16h2v1h-2" +
  "zM14 16h1v1h-1zM16 16h2v1h-2zM19 16h3v1h-3zM23 16h1v1h-1zM25 16h3v1h-3zM29 16h1v1h-1zM31 16h2v1h-2zM0 17h2v1h-2zM5 17h1v1h-1zM7 17h3v1h-3zM11 17h2v1h-2zM14 17h1" +
  "v1h-1zM16 17h1v1h-1zM21 17h1v1h-1zM23 17h3v1h-3zM29 17h3v1h-3zM1 18h1v1h-1zM5 18h2v1h-2zM10 18h4v1h-4zM18 18h1v1h-1zM22 18h1v1h-1zM27 18h4v1h-4zM32 18h1v1h-1zM2" +
  " 19h3v1h-3zM7 19h2v1h-2zM10 19h2v1h-2zM13 19h7v1h-7zM21 19h1v1h-1zM23 19h2v1h-2zM27 19h2v1h-2zM32 19h1v1h-1zM1 20h3v1h-3zM6 20h6v1h-6zM16 20h4v1h-4zM22 20h4v1h-" +
  "4zM30 20h3v1h-3zM4 21h2v1h-2zM8 21h3v1h-3zM13 21h10v1h-10zM25 21h2v1h-2zM0 22h3v1h-3zM5 22h2v1h-2zM8 22h2v1h-2zM11 22h1v1h-1zM13 22h1v1h-1zM15 22h1v1h-1zM20 22h" +
  "1v1h-1zM24 22h7v1h-7zM32 22h1v1h-1zM1 23h2v1h-2zM7 23h1v1h-1zM9 23h2v1h-2zM14 23h1v1h-1zM16 23h1v1h-1zM18 23h1v1h-1zM21 23h1v1h-1zM23 23h4v1h-4zM29 23h1v1h-1zM0" +
  " 24h1v1h-1zM3 24h5v1h-5zM9 24h1v1h-1zM11 24h2v1h-2zM15 24h3v1h-3zM19 24h2v1h-2zM23 24h6v1h-6zM8 25h1v1h-1zM10 25h2v1h-2zM14 25h1v1h-1zM19 25h2v1h-2zM22 25h3v1h-" +
  "3zM28 25h1v1h-1zM32 25h1v1h-1zM0 26h7v1h-7zM9 26h2v1h-2zM13 26h2v1h-2zM16 26h1v1h-1zM20 26h2v1h-2zM24 26h1v1h-1zM26 26h1v1h-1zM28 26h1v1h-1zM30 26h2v1h-2zM0 27h" +
  "1v1h-1zM6 27h1v1h-1zM8 27h2v1h-2zM12 27h1v1h-1zM19 27h2v1h-2zM24 27h1v1h-1zM28 27h1v1h-1zM0 28h1v1h-1zM2 28h3v1h-3zM6 28h1v1h-1zM10 28h5v1h-5zM16 28h1v1h-1zM19 " +
  "28h1v1h-1zM22 28h1v1h-1zM24 28h5v1h-5zM30 28h3v1h-3zM0 29h1v1h-1zM2 29h3v1h-3zM6 29h1v1h-1zM8 29h3v1h-3zM12 29h1v1h-1zM14 29h2v1h-2zM17 29h1v1h-1zM19 29h3v1h-3z" +
  "M24 29h1v1h-1zM26 29h2v1h-2zM29 29h3v1h-3zM0 30h1v1h-1zM2 30h3v1h-3zM6 30h1v1h-1zM9 30h1v1h-1zM11 30h1v1h-1zM13 30h1v1h-1zM21 30h2v1h-2zM24 30h5v1h-5zM32 30h1v1" +
  "h-1zM0 31h1v1h-1zM6 31h1v1h-1zM9 31h4v1h-4zM14 31h5v1h-5zM21 31h4v1h-4zM27 31h2v1h-2zM0 32h7v1h-7zM8 32h1v1h-1zM12 32h3v1h-3zM16 32h1v1h-1zM20 32h2v1h-2zM24 32h" +
  "2v1h-2zM27 32h1v1h-1zM29 32h1v1h-1zM31 32h1v1h-1z";
