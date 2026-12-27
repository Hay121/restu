import type { ReactNode } from "react";

// Daftar di atas selembar kertas, untuk hal-hal yang masing-masing punya halaman rinciannya.
export const Rows = ({ className = "", children }: { className?: string; children: ReactNode }) => <ul className={`bg-kertas shadow-kertas ${className}`}>{children}</ul>;
