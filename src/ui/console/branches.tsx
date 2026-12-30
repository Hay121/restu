import { Package, ScrollText, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { ConsoleLink } from "./link";

type Branch = { href: string; label: string; icon: LucideIcon };

// Halaman yang jarang dibuka tidak punya menunya sendiri, supaya menunya tetap sedikit. Jalannya tombol di kepala halaman
// induknya, dan dari sana kembali lewat tautan di atas judulnya.
const BRANCHES = {
  "/percakapan": { href: "/pelanggan", label: "Pelanggan", icon: Users },
  "/pesanan": { href: "/katalog", label: "Katalog", icon: Package },
  "/batas-kuasa": { href: "/uji-batas", label: "Uji Batas", icon: ShieldCheck },
  "/jejak": { href: "/audit", label: "Audit", icon: ScrollText },
} satisfies Record<string, Branch>;

const branchOf = (href: string): Branch | undefined => (BRANCHES as Record<string, Branch>)[href];

// Alamat ini sendiri, atau yang ada di bawahnya.
const isUnder = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

// Menu yang menaungi halaman yang terbuka: halamannya sendiri, rinciannya, dan cabangnya.
export function covers(href: string, pathname: string): boolean {
  const branch = branchOf(href);
  return isUnder(pathname, href) || (branch !== undefined && isUnder(pathname, branch.href));
}

export function BranchLink({ from }: { from: keyof typeof BRANCHES }) {
  const { href, label, icon: Icon } = BRANCHES[from];
  return (
    <ConsoleLink href={href} className="tombol tombol-polos tombol-kecil">
      <Icon size={18} strokeWidth={2} aria-hidden /> {label}
    </ConsoleLink>
  );
}
