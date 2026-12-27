import { ChevronRight, User } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { Avatar } from "@/ui/avatar";

type Props = { customers: StageView["awaitingReply"]; onOpen: (customerId: string) => void };

// Pelanggan lain yang percakapannya dipegang pemilik dan menunggu balasannya, masing-masing secarik kertas.
export const AwaitingSlips = ({ customers, onOpen }: Props) => (
  <ul className="grid grid-cols-1 gap-2.5">
    {customers.map(({ customerId, customerName }) => (
      <li key={customerId}>
        <button type="button" onClick={() => onOpen(customerId)} className="bisa-diangkat flex w-full cursor-pointer items-center gap-3 bg-kertas px-4 py-3 text-left shadow-kertas">
          <Avatar name={customerName} />
          <span className="min-w-0 flex-1">
            <span className="block leading-snug font-bold">{customerName} menunggu balasanmu</span>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-manual">
              <User size={16} strokeWidth={2.1} className="shrink-0" aria-hidden /> Buka percakapan
            </span>
          </span>
          <ChevronRight size={20} strokeWidth={2} className="shrink-0" aria-hidden />
        </button>
      </li>
    ))}
  </ul>
);
