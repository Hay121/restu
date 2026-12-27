"use client";

import { MessagePage } from "@/ui/message-page";
import { VideoLink } from "@/ui/video-link";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <MessagePage title="Halaman ini belum bisa dibuka" text="Ada gangguan sebentar. Datamu tidak hilang. Coba lagi beberapa saat lagi.">
      <button type="button" className="tombol w-full text-lg sm:w-auto sm:px-9" onClick={retry}>
        Coba lagi
      </button>
      <VideoLink />
    </MessagePage>
  );
}
