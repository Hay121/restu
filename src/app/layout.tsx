import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Restu",
  description: "Agen operasional toko chat yang selalu minta restu untuk keputusan penting.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
