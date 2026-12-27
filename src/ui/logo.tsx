import Link from "next/link";

// isMark: di bilah yang sempit cukup lambangnya.
export const Logo = ({ isMark = false }: { isMark?: boolean }) => (
  <Link href="/" className="inline-flex min-h-11 min-w-11 items-center gap-2 text-[1.4375rem] font-extrabold tracking-[-0.035em]">
    <svg viewBox="0 0 32 32" className="size-[1.875rem] shrink-0" fill="none" stroke="currentColor" aria-hidden>
      <circle cx="16" cy="16" r="14" className="fill-kertas" strokeWidth="2.6" />
      <path d="m10 16.5 4.2 4.2L22.5 12" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className={isMark ? "sr-only" : ""}>Restu</span>
  </Link>
);
