import { Restu } from "@/ui/art/restu";
import { ConsoleLink } from "@/ui/console/link";
import { EmptyState, Page } from "@/ui/console/page";

const Puzzled = ({ className }: { className: string }) => <Restu mood="puzzled" className={className} />;

export default function ConsoleNotFound() {
  return (
    <Page title="Tidak ada di tokomu">
      <EmptyState text="Alamatnya mungkin salah ketik, atau isinya milik toko demo yang sudah terhapus." scene={Puzzled}>
        <ConsoleLink href="/beranda" className="tombol px-8">
          Ke Beranda
        </ConsoleLink>
      </EmptyState>
    </Page>
  );
}
