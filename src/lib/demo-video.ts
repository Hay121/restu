// Video demo dari DEMO_VIDEO_URL. Yang bisa diputar di halaman hanya YouTube dan berkas video. Selain itu, misalnya
// Google Drive, hanya menjadi tautan, karena cara menyematkannya tidak ada di dokumentasi resminya.
export type DemoVideo = {
  url: string;
  siteName: string;
  player: { tag: "iframe" | "video"; src: string } | null;
};

const YOUTUBE = /^https:\/\/(?:youtu\.be\/|(?:(?:www|m)\.)?youtube\.com\/(?:embed\/|watch\?(?:.*&)?v=))([\w-]{11})/;
const VIDEO_FILE = /\.(mp4|webm)$/i;

export function readDemoVideo(url: string | undefined): DemoVideo | null {
  if (!url) return null;
  const youtubeId = url.match(YOUTUBE)?.[1];
  if (youtubeId) {
    const src = `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0`;
    return { url, siteName: "YouTube", player: { tag: "iframe", src } };
  }
  const { host, pathname } = new URL(url);
  return { url, siteName: host, player: VIDEO_FILE.test(pathname) ? { tag: "video", src: url } : null };
}
