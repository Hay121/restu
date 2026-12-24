import { useId } from "react";

type Props = {
  label: string;
  hint: string;
  options: string[];
  maxLength: number;
  value: string;
  isFocused?: boolean; // Bila kotaknya muncul karena tombol yang baru ditekan, fokusnya pindah ke pilihan pertama.
  onChange: (text: string) => void;
};

// Kotak isian dengan pilihan cepat. Pilihannya hanya mengisi kotaknya, jadi masih bisa diubah sebelum dikirim.
export function QuickText({ label, hint, options, maxLength, value, isFocused = false, onChange }: Props) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
        {options.map((text, index) => (
          <button
            key={text}
            type="button"
            autoFocus={isFocused && index === 0}
            onClick={() => onChange(text)}
            className="min-h-11 cursor-pointer rounded-m border border-garis-kuat px-3 text-sm hover:bg-manual-lembut"
          >
            {text}
          </button>
        ))}
      </div>
      <input
        id={id}
        type="text"
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={`${id}-petunjuk`}
        className="mt-2 min-h-11 w-full scroll-mb-44 rounded-m border border-garis-kuat bg-permukaan px-3"
      />
      <p id={`${id}-petunjuk`} className="mt-1 text-xs text-tinta-2">
        {hint}
      </p>
    </>
  );
}
