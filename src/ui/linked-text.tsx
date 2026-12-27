import { Unbroken } from "./unbroken";

// Pesan dari toko, dengan tautan yang bisa ditekan. Tautan hanya ditempelkan server, jadi teks dari pelanggan tidak boleh
// lewat sini.
export function LinkedText({ text }: { text: string }) {
  return text.split(/(https?:\/\/\S+)/).map((part, index) =>
    index % 2 === 0 ? (
      <Unbroken key={index} text={part} />
    ) : (
      <a key={index} href={part} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center font-semibold text-agen underline underline-offset-4">
        <span className="truncate">{part}</span>
      </a>
    ),
  );
}
