import type { ReactNode } from "react";

const TAIL = {
  left: "before:top-1/2 before:right-full before:-mr-px before:h-5 before:w-3.5 before:-translate-y-1/2 before:[clip-path:polygon(100%_0,100%_100%,0_55%)]",
  right: "before:top-1/2 before:left-full before:-ml-px before:h-5 before:w-3.5 before:-translate-y-1/2 before:[clip-path:polygon(0_0,0_100%,100%_55%)]",
  down: "before:top-full before:left-9 before:-mt-px before:h-3.5 before:w-6 before:[clip-path:polygon(0_0,100%_0,25%_100%)]",
  // Di layar sempit sosoknya di bawah balon, di layar lebar di kirinya.
  beside:
    "max-md:before:top-full max-md:before:left-9 max-md:before:-mt-px max-md:before:h-3.5 max-md:before:w-6 max-md:before:[clip-path:polygon(0_0,100%_0,25%_100%)] md:before:right-full md:before:bottom-28 md:before:-mr-px md:before:h-7 md:before:w-5 md:before:[clip-path:polygon(100%_0,100%_100%,0_60%)]",
};

// Balon ucapan sosok Restu. tail: sisi tempat sosoknya berdiri.
export const Bubble = ({ tail = "left", className = "px-5 py-3.5", children }: { tail?: keyof typeof TAIL; className?: string; children: ReactNode }) => (
  <div className={`relative w-fit rounded-l bg-kertas shadow-kertas before:absolute before:bg-kertas ${TAIL[tail]} ${className}`}>{children}</div>
);
