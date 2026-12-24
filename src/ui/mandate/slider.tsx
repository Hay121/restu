import { useId } from "react";

type Props = {
  label: string;
  value: number;
  saved: number; // Nilai yang sedang berlaku.
  min?: number;
  max: number;
  step: number;
  format: (value: number) => string;
  isBelow?: boolean; // Labelnya di bawah penggeser, untuk yang menempel di bawah penggaris.
  onChange: (value: number) => void;
};

// Pegangannya sejajar dengan batas warna di penggaris, jadi penggesernya sedikit lebih lebar daripada penggarisnya.
export function Slider({ label, value, saved, min = 0, max, step, format, isBelow = false, onChange }: Props) {
  const id = useId();
  return (
    <div className={`flex flex-col ${isBelow ? "flex-col-reverse" : ""}`}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <label htmlFor={id}>{label}</label>
        <span aria-hidden className="tabular-nums">
          {value !== saved && <span className="mr-2 text-tinta-2 line-through">{format(saved)}</span>}
          <span className="text-base font-semibold">{format(value)}</span>
        </span>
      </p>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        className="geser -mx-3.5 h-11 w-[calc(100%+1.75rem)] cursor-pointer"
      />
    </div>
  );
}
