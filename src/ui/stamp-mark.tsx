const ANIMATION = {
  now: "motion-safe:animate-cap",
  later: "motion-safe:animate-cap [animation-delay:500ms]",
  none: "",
};

type Props = { isApproved: boolean; name: string; time: string; animation: keyof typeof ANIMATION };

// Cap tanda pemilik sudah memutuskan. Motif khas Restu (PRD §7.1).
export function StampMark({ isApproved, name, time, animation }: Props) {
  const tone = isApproved ? "border-restu text-restu" : "border-tolak text-tolak";
  return (
    <div className={`w-fit -rotate-8 rounded-s border-3 border-double bg-permukaan/80 px-3 py-1 text-center ${tone} ${ANIMATION[animation]}`}>
      <p className="text-xl font-bold tracking-wide @max-3xs:text-base">{isApproved ? "DIRESTUI" : "DITOLAK"}</p>
      <p className="text-xs font-semibold">
        {name}, {time}
      </p>
    </div>
  );
}
