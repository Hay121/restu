// Sakelar geser untuk satu pilihan yang langsung berlaku. Isinya tetap kotak centang biasa, jadi papan ketik dan pembaca
// layar bekerja seperti seharusnya.
export const Switch = ({ label, isOn, onChange }: { label: string; isOn: boolean; onChange: (isOn: boolean) => void }) => (
  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold">
    <input type="checkbox" checked={isOn} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
    <span
      aria-hidden
      className="relative h-6 w-11 shrink-0 rounded-full bg-tinta/45 outline-offset-3 outline-tinta transition-colors peer-checked:bg-tinta peer-focus-visible:outline-3 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-kertas motion-safe:after:transition-transform peer-checked:after:translate-x-5"
    />
    {label}
  </label>
);
