// Tiga titik "sedang mengetik". Kalimatnya untuk pembaca layar ditulis di sebelahnya.
export const TypingDots = ({ className = "bg-tinta-2" }: { className?: string }) => (
  <span aria-hidden className="inline-flex gap-1 py-1.5">
    {[0, 150, 300].map((delay) => (
      <span key={delay} style={{ animationDelay: `${delay}ms` }} className={`size-[7px] rounded-full motion-safe:animate-ketik ${className}`} />
    ))}
  </span>
);
