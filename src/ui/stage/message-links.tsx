import Link from "next/link";

// Tautan yang ditempelkan server di akhir pesan (src/domain/payments/bill.ts dan files/receipt-link.ts). Di rekaman Mode Tur
// alamatnya diganti "(tautan bayar)", jadi tombolnya tergambar tetapi tidak menuju ke mana pun.
const LINK = /\s*(Bayar di sini|Kuitansi): (https?:\/\/\S+|\(tautan \w+\))\s*/;

type MessageLink = { label: string; address: string };

// Memisahkan kalimatnya dari tautan bayar dan kuitansinya, supaya tautannya bisa digambar sebagai tombol.
export function readLinks(text: string): { words: string; links: MessageLink[] } {
  const parts = text.split(LINK); // Teks, nama tautannya, alamatnya, lalu teks lagi.
  return {
    words: parts.filter((part, index) => index % 3 === 0 && part).join("\n\n"),
    links: parts.flatMap((name, index) => (index % 3 === 1 ? [{ label: name === "Kuitansi" ? "Buka kuitansi" : name, address: parts[index + 1] ?? "" }] : [])),
  };
}

export const hasReceipt = (text: string) => text.includes("Kuitansi: ");

// Halaman bayar tiruan (src/app/bayar) milik aplikasi ini juga.
const ownPathOf = (address: string) => /^https?:\/\/[^/]+(\/bayar\/[^/]+)$/.exec(address)?.[1];

// isHere: halaman bayar tiruannya menggantikan halaman ini, supaya "Kembali" tidak membuka Panggung kedua.
// isOver: tagihannya sudah dibayar, jadi yang menonjol cukup kuitansinya.
export function LinkButton({ label, address, isHere = false, isOver = false }: MessageLink & { isHere?: boolean; isOver?: boolean }) {
  const look = `tombol tombol-kecil mt-2.5 w-full ${isOver ? "tombol-polos" : ""}`;
  const ownPath = isHere && ownPathOf(address);
  if (!address.startsWith("http")) return <span className={look}>{label}</span>;
  if (ownPath) {
    return (
      <Link href={ownPath} prefetch={false} className={look}>
        {label} <span className="sr-only">{address}</span>
      </Link>
    );
  }
  return (
    <a href={address} target="_blank" rel="noreferrer" className={look}>
      {label} <span className="sr-only">{address}</span>
    </a>
  );
}
