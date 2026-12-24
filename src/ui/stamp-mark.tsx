// Cap tanda pemilik sudah memutuskan. Motif khas Restu (PRD §7.1).
export function StampMark({ name, time }: { name: string; time: string }) {
  return (
    <div className="w-fit -rotate-8 rounded-s border-3 border-double border-restu bg-permukaan/80 px-3 py-1 text-center text-restu motion-safe:animate-cap">
      <p className="text-xl font-bold tracking-wide">DIRESTUI</p>
      <p className="text-xs font-semibold">
        {name}, {time}
      </p>
    </div>
  );
}
