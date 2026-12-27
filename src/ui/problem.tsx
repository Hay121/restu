import { TriangleAlert } from "lucide-react";

// Sebab sebuah aksi ditolak, tepat di dekat tombolnya. Langsung dibacakan pembaca layar.
export const Problem = ({ text }: { text: string | null }) =>
  text && (
    <p role="alert" className="my-2 flex items-start gap-2 rounded-s bg-tolak-lembut px-3 py-2 text-sm font-semibold text-tolak">
      <TriangleAlert size={18} strokeWidth={2} className="mt-px shrink-0" aria-hidden /> {text}
    </p>
  );
