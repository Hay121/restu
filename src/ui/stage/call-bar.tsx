import { Hourglass, User } from "lucide-react";
import type { StageView } from "@/agent/trace/stage";
import { pausedLook } from "./paused-band";
import { askingLine } from "./sentences";

type Props = {
  agent: Pick<StageView["agent"], "isPaused" | "blownBecause">;
  pending: StageView["approvals"];
  awaitingReply: StageView["awaitingReply"];
  onAnswer: (customerId: string | null) => void; // null bila tidak perlu berpindah pelanggan.
};

// Yang memanggil pemilik dari tab lain di ponsel: restu lebih dulu, baru percakapan yang ia pegang sendiri (PRD §7.4).
// Wujudnya sobekan kuning yang sama dengan di atas Kartu Restu. Selama Restu dijeda, sobekannya sekaligus mengabarkan itu.
export function CallBar({ agent, pending: [approval, ...otherApprovals], awaitingReply: [customer, ...otherCustomers], onAnswer }: Props) {
  if (!approval && !customer) return null;
  const who = otherCustomers.length > 0 ? `${otherCustomers.length + 1} pelanggan` : customer?.customerName;
  const { icon: Icon, tone, news, text } = approval
    ? { icon: Hourglass, tone: "bg-tunggu-isi", news: null, text: otherApprovals.length > 0 ? `Restu menunggu ${otherApprovals.length + 1} keputusanmu` : askingLine(approval) }
    : agent.isPaused
      ? { ...pausedLook(agent), news: agent.blownBecause ? "Sekring putus." : "Restu dijeda.", text: `${who} menunggumu.` }
      : { icon: User, tone: "bg-kertas", news: null, text: `${who} menunggu balasanmu` };
  return (
    <div className="bayang-kertas shrink-0 px-3.5 pb-2 motion-safe:animate-taruh lg:hidden">
      <div className={`lubang-bawah relative flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 pr-2.5 pb-3 pl-4 ${tone}`}>
        <Icon size={21} strokeWidth={2.1} className="shrink-0" aria-hidden />
        <p className={`min-w-0 grow basis-32 leading-tight font-extrabold ${news ? "max-[23.5rem]:text-sm" : ""}`}>
          {news} <span className="block">{text}</span>
        </p>
        <button type="button" onClick={() => onAnswer(approval ? null : (customer?.customerId ?? null))} className={`tombol tombol-kecil after:absolute after:inset-0 ${news ? "tombol-polos text-tinta" : ""}`}>
          {approval ? "Putuskan" : "Balas"}
        </button>
      </div>
    </div>
  );
}
