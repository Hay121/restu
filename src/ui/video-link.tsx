// Jalan lain untuk melihat Restu saat toko demonya tidak bisa dibuka. Tidak tampil selama videonya belum ada.
export function VideoLink() {
  const url = process.env.DEMO_VIDEO_URL;
  if (!url) return null;
  return (
    <p className="mt-4">
      <a href={url} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Tonton video demo
      </a>
    </p>
  );
}
