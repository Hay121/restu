export const LoadingTrace = () => (
  <div>
    <p className="font-semibold">Membuka Jejak…</p>
    <div aria-hidden className="mt-4 grid gap-2.5 motion-safe:animate-pulse">
      {["w-3/4", "w-full", "w-2/3", "w-5/6"].map((width) => (
        <span key={width} className={`h-5 rounded-s bg-arsip-tua ${width}`} />
      ))}
    </div>
  </div>
);
