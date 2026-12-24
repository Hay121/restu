"use client";

import { Page } from "@/ui/console/page";

// Menu dan tombol Jeda tetap bisa dipakai: yang gagal hanya isi halamannya.
export default function ConsoleError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Page title="Bagian ini belum bisa dibuka">
      <p className="mt-3 max-w-xl text-lg text-tinta-2">Ada yang gagal di server atau di browsermu. Datamu tidak hilang; coba lagi sebentar lagi.</p>
      <button type="button" onClick={retry} className="mt-6 min-h-11 cursor-pointer rounded-m bg-tinta px-6 font-semibold text-kertas">
        Coba lagi
      </button>
    </Page>
  );
}
