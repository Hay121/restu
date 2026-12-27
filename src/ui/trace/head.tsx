import { Switch } from "@/ui/switch";

// Judul Jejak di atas meja, dengan sakelar untuk argumen, hasil mentah, dan nomor aturannya.
export const TraceHead = ({ title = "Jejak", isTechnical, onTechnical }: { title?: string; isTechnical: boolean; onTechnical: (isOn: boolean) => void }) => (
  <div className="flex min-h-13 flex-wrap items-center justify-between gap-x-4">
    <h2 className="text-xl font-extrabold">{title}</h2>
    <Switch label="Tampilan teknis" isOn={isTechnical} onChange={onTechnical} />
  </div>
);
