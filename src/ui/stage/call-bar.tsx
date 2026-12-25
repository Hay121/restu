import { Hourglass, User } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { askingLine } from "./sentences";

type Props = {
  pending: StageView["approvals"];
  awaitingReply: StageView["awaitingReply"];
  onAnswer: (customerId: string | null) => void; // null bila tidak perlu berpindah pelanggan.
};

// Yang memanggil pemilik dari tab lain di ponsel: restu lebih dulu, baru percakapan yang ia pegang sendiri (PRD §7.4).
export function CallBar({ pending: [approval, ...otherApprovals], awaitingReply: [customer, ...otherCustomers], onAnswer }: Props) {
  if (!approval && !customer) return null;
  const Icon = approval ? Hourglass : User;
  return (
    <button
      type="button"
      onClick={() => onAnswer(approval ? null : (customer?.customerId ?? null))}
      className={`flex min-h-11 cursor-pointer flex-wrap items-center gap-2 rounded-m px-3 py-2 text-left text-sm font-semibold lg:hidden ${approval ? "bg-tunggu-lembut text-tunggu" : "bg-manual-lembut text-manual"}`}
    >
      <Icon size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
      <span className="min-w-0 grow basis-24">
        {approval
          ? otherApprovals.length > 0
            ? `Restu menunggu ${otherApprovals.length + 1} keputusanmu`
            : askingLine(approval)
          : `${otherCustomers.length > 0 ? `${otherCustomers.length + 1} pelanggan` : customer?.customerName} menunggu balasanmu`}
      </span>
      <span className="underline underline-offset-4">Lihat</span>
    </button>
  );
}
