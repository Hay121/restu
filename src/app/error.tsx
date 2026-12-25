"use client";

import { MessagePage } from "@/ui/message-page";
import { VideoLink } from "@/ui/video-link";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <MessagePage title="Halaman ini belum bisa dibuka" text="Ada yang gagal di server atau di browsermu. Datamu tidak hilang; coba lagi sebentar lagi.">
      <button className="min-h-13 cursor-pointer rounded-m bg-tinta px-8 text-lg font-semibold text-kertas" onClick={retry}>
        Coba lagi
      </button>
      <VideoLink />
    </MessagePage>
  );
}
