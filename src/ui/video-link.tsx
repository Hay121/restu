// Jalan lain untuk melihat Restu saat toko demonya tidak bisa dibuka. Tidak tampil selama videonya belum ada.
export function VideoLink() {
  const url = process.env.DEMO_VIDEO_URL;
  if (!url) return null;
  return (
    <p className="mt-4">
      <a href={url} className="inline-flex min-h-11 items-center font-bold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]">
        Tonton video demo
      </a>
    </p>
  );
}
