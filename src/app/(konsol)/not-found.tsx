import { TextLink } from "@/ui/console/link";
import { Page } from "@/ui/console/page";

export default function ConsoleNotFound() {
  return (
    <Page title="Tidak ada di tokomu">
      <p className="mt-3 max-w-xl text-lg text-tinta-2">Alamatnya mungkin salah ketik, atau isinya milik toko demo yang sudah terhapus.</p>
      <TextLink href="/beranda">Ke Beranda</TextLink>
    </Page>
  );
}
