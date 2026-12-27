// Tautan yang ditempelkan server di akhir pesan (src/domain/payments/bill.ts dan files/receipt-link.ts). Di rekaman Mode Tur
// alamatnya diganti "(tautan bayar)", jadi tombolnya tergambar tetapi tidak menuju ke mana pun.
const LINK = /\s*(Bayar di sini|Kuitansi): (https?:\/\/\S+|\(tautan \w+\))\s*/;

type Link = { label: string; address: string };

// Memisahkan kalimatnya dari tautan bayar dan kuitansinya, supaya tautannya bisa digambar sebagai tombol.
export function readLinks(text: string): { words: string; links: Link[] } {
  const parts = text.split(LINK); // Teks, nama tautannya, alamatnya, lalu teks lagi.
  return {
    words: parts.filter((part, index) => index % 3 === 0 && part).join("\n\n"),
    links: parts.flatMap((name, index) => (index % 3 === 1 ? [{ label: name === "Kuitansi" ? "Buka kuitansi" : name, address: parts[index + 1] ?? "" }] : [])),
  };
}

export function LinkButton({ label, address }: Link) {
  const look = "tombol tombol-kecil mt-2.5 w-full";
  if (!address.startsWith("http")) return <span className={look}>{label}</span>;
  return (
    <a href={address} target="_blank" rel="noreferrer" className={look}>
      {label} <span className="sr-only">{address}</span>
    </a>
  );
}
