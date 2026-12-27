import { Hourglass, User } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { askingLine } from "./sentences";

type Props = {
  pending: StageView["approvals"];
  awaitingReply: StageView["awaitingReply"];
  onAnswer: (customerId: string | null) => void; // null bila tidak perlu berpindah pelanggan.
};

// Yang memanggil pemilik dari tab lain di ponsel: restu lebih dulu, baru percakapan yang ia pegang sendiri (PRD §7.4).
// Wujudnya sobekan kuning yang sama dengan di atas Kartu Restu.
export function CallBar({ pending: [approval, ...otherApprovals], awaitingReply: [customer, ...otherCustomers], onAnswer }: Props) {
  if (!approval && !customer) return null;
  const Icon = approval ? Hourglass : User;
  return (
    <div className="bayang-kertas shrink-0 px-3.5 pb-2 motion-safe:animate-taruh lg:hidden">
      <div className={`lubang-bawah relative flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 pr-2.5 pb-3 pl-4 ${approval ? "bg-tunggu-isi" : "bg-kertas"}`}>
        <Icon size={21} strokeWidth={2.1} className="shrink-0" aria-hidden />
        <p className="min-w-0 grow basis-32 leading-tight font-extrabold">
          {approval
            ? otherApprovals.length > 0
              ? `Restu menunggu ${otherApprovals.length + 1} keputusanmu`
              : askingLine(approval)
            : `${otherCustomers.length > 0 ? `${otherCustomers.length + 1} pelanggan` : customer?.customerName} menunggu balasanmu`}
        </p>
        <button type="button" onClick={() => onAnswer(approval ? null : (customer?.customerId ?? null))} className="tombol tombol-kecil after:absolute after:inset-0">
          {approval ? "Putuskan" : "Balas"}
        </button>
      </div>
    </div>
  );
}
