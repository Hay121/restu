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
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <div className="mt-2 flex flex-wrap gap-2 *:grow empty:hidden">
        {options.map((text, index) => (
          <button
            key={text}
            type="button"
            aria-pressed={text === value}
            autoFocus={isFocused && index === 0}
            onClick={() => onChange(text)}
            className={`min-h-11 cursor-pointer rounded-m border-[1.5px] px-3.5 text-sm font-bold ${text === value ? "border-tinta bg-tinta text-kertas" : "border-garis-kuat bg-kertas hover:bg-air"}`}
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
        placeholder={options.length > 0 ? "Atau tulis sendiri" : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={`${id}-petunjuk`}
        className="isian mt-2.5 w-full scroll-mb-44"
      />
      <p id={`${id}-petunjuk`} className="mt-1 text-sm text-tinta-2">
        {hint}
      </p>
    </>
  );
}
