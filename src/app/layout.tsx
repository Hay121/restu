import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { SiteFooter } from "@/ui/site-footer";
import { InkFilter } from "@/ui/stamp/ink-filter";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });
// Hanya untuk tampilan teknis di Jejak, jadi tidak ikut dimuat lebih dulu di halaman lain.
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", preload: false });

export const metadata: Metadata = {
  // Aplikasi chat hanya mau alamat gambar yang lengkap. CI membangun tanpa APP_URL.
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: "Restu, agen AI untuk toko chat", template: "%s | Restu" },
  description: "Agen AI yang mengurus pesanan toko chat, dan selalu minta restu untuk keputusan penting.",
  openGraph: { siteName: "Restu", locale: "id_ID", type: "website" },
};

export const viewport: Viewport = { themeColor: "#63baab", viewportFit: "cover" }; // Bilah peramban ponsel sewarna mejanya.

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${jakarta.variable} ${jetbrains.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <InkFilter />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
