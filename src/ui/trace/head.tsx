import type { ReactNode } from "react";
import { Switch } from "@/ui/switch";

type Props = { title?: string; isTechnical: boolean; onTechnical: (isOn: boolean) => void; children?: ReactNode };

// Judul Jejak di atas meja, dengan sakelar untuk argumen, hasil mentah, dan nomor aturannya. children: tautan di antaranya.
export const TraceHead = ({ title = "Jejak", isTechnical, onTechnical, children }: Props) => (
  <div className="flex min-h-13 flex-wrap items-center justify-between gap-x-4">
    <h2 className="text-xl font-extrabold">{title}</h2>
    {children}
    <Switch label="Tampilan teknis" isOn={isTechnical} onChange={onTechnical} />
  </div>
);
