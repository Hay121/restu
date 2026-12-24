import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-xl font-bold">
      <svg viewBox="0 0 32 32" className="size-7 text-restu" fill="none" stroke="currentColor" aria-hidden>
        <circle cx="16" cy="16" r="14" strokeWidth="2.5" />
        <path d="m10 16.5 4.2 4.2L22.5 12" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Restu
    </Link>
  );
}
