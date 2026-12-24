// Judul panel Jejak, dengan sakelar untuk argumen, hasil mentah, dan nomor aturannya.
export const TraceHead = ({ isTechnical, onTechnical }: { isTechnical: boolean; onTechnical: (isOn: boolean) => void }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4">
    <h2 className="text-lg font-bold">Jejak</h2>
    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-agen-lembut" checked={isTechnical} onChange={(event) => onTechnical(event.target.checked)} />
      Tampilan teknis
    </label>
  </div>
);
