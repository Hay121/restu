"use client";

import { Restu } from "@/ui/art/restu";
import { EmptyState, Page } from "@/ui/console/page";

const Puzzled = ({ className }: { className: string }) => <Restu mood="puzzled" className={className} />;

// Menu dan tombol Jeda tetap bisa dipakai: yang gagal hanya isi halamannya.
export default function ConsoleError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Page title="Bagian ini belum bisa dibuka">
      <EmptyState text="Ada yang gagal di server atau di browsermu. Datamu tidak hilang; coba lagi sebentar lagi." scene={Puzzled}>
        <button type="button" onClick={retry} className="tombol px-8">
          Coba lagi
        </button>
      </EmptyState>
    </Page>
  );
}
