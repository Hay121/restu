"use client";

import { MessagePage } from "@/ui/message-page";

export default function DemoError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <MessagePage title="Toko demo belum bisa dibuka" text="Basis data kami tidak menjawab. Tokomu tidak hilang; coba lagi sebentar lagi.">
      <button className="min-h-13 cursor-pointer rounded-m bg-tinta px-8 text-lg font-semibold text-kertas" onClick={retry}>
        Coba lagi
      </button>
    </MessagePage>
  );
}
