import type { ReactNode } from "react";

// Yang diam di tepi atas panel Jejak. Kertasnya digambar lagi di sini, karena langkahnya lewat di baliknya.
export const Pinned = ({ children, className = "z-10" }: { children: ReactNode; className?: string }) => (
  <div data-pinned className={`sticky top-0 -mx-(--jarak-tepi) -mt-3 ${className}`}>
    <div className="kertas-sambung py-3 shadow-[0_8px_8px_-6px_rgb(12_42_38/0.35)]">{children}</div>
  </div>
);
