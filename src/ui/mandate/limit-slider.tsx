import { useId, type ReactNode } from "react";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  children: ReactNode; // Gambar bendanya. Lebarnya mengikuti nilainya.
  onChange: (value: number) => void;
};

// Satu batas sebagai benda yang ditarik ujungnya: makin panjang, makin longgar. Yang digeser <input type="range"> di atasnya.
// Jalurnya mulai sesudah --pangkal, jadi di nilai terkecil pun bendanya masih utuh.
export function LimitSlider({ label, value, min, max, step, text, children, onChange }: Props) {
  const id = useId();
  const part = (value - min) / (max - min);
  return (
    <div>
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      <p className="text-xl font-extrabold tabular-nums">{text}</p>
      <div className="relative mt-1 h-12 touch-pan-y [--lebar-jari:2.75rem] [--pangkal:2.5rem]">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={text}
          onChange={(event) => onChange(event.target.valueAsNumber)}
          className="geser peer absolute inset-y-0 left-(--pangkal) z-10 h-full w-[calc(100%-var(--pangkal))] cursor-ew-resize"
        />
        <span aria-hidden className="absolute inset-x-1 top-1/2 h-1 -translate-y-1/2 rounded-full bg-current/20" />
        <div aria-hidden style={{ width: `calc((var(--pangkal) + var(--lebar-jari)) * ${1 - part} + 100% * ${part})` }} className="absolute inset-y-0 left-0 outline-offset-2 outline-current peer-focus-visible:rounded-m peer-focus-visible:outline-3">
          {children}
        </div>
      </div>
    </div>
  );
}
