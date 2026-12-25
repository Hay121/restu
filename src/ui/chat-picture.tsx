import Image from "next/image";

// Gambar yang dikirim pelanggan. Ditekan untuk membukanya utuh. Ukurannya sama dengan gambar contoh buatan server
// (src/domain/demo/proof-image.ts), supaya tempatnya sudah pas sebelum gambarnya terbaca.
export const ChatPicture = ({ url }: { url: string }) => (
  <a href={url} target="_blank" className="mt-1 mb-2 block w-fit">
    <Image src={url} alt="Gambar dari pelanggan. Buka ukuran penuh." width={640} height={860} unoptimized className="h-auto w-36 rounded-s border border-garis" />
  </a>
);
