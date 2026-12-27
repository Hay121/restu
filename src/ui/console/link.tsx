import Link from "next/link";
import type { ComponentProps } from "react";

// Tautan di dalam konsol. Tujuannya tidak dimuat lebih dulu: semua halaman konsol dibaca langsung dari basis data, dan
// Next.js akan mengulangi pemuatan awal itu untuk semua tautan yang terlihat setiap kali layarnya diperbarui.
export const ConsoleLink = (props: ComponentProps<typeof Link>) => <Link prefetch={false} {...props} />;

export const TEXT_LINK = "inline-flex min-h-11 items-center font-bold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]";
export const TextLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <ConsoleLink href={href} className={TEXT_LINK}>
    {children}
  </ConsoleLink>
);
