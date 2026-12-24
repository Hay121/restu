// Sebab sebuah aksi ditolak, tepat di dekat tombolnya. Langsung dibacakan pembaca layar.
export const Problem = ({ text }: { text: string | null }) =>
  text && (
    <p role="alert" className="my-2 text-sm font-semibold text-tolak">
      {text}
    </p>
  );
