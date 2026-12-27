import type { Shell } from "@/agent/console/shell";
import { formatWib } from "@/lib/time";
import { Avatar } from "@/ui/avatar";
import { Logo } from "@/ui/logo";
import { askingSentence, pausedNote } from "@/ui/stage/sentences";
import { LiveUpdates } from "./live-updates";
import { BottomNav, MoreMenu, SideNav } from "./nav";
import { TopBar } from "./top-bar";

// Kerangka semua layar konsol (PRD §7.4): menu, bilah atas, lalu isi halamannya. --dasar-lekat adalah tempat bilah tombol
// menempel di dasar layar: di ponsel tepat di atas navigasi bawah.
export function ConsoleShell({ shell, hidden, children }: { shell: Shell; hidden: string[]; children: React.ReactNode }) {
  const { mark, store, agent, pending, needsYou } = shell;
  const waiting = { decisions: pending.length, replies: needsYou.length };
  const validity = (
    <p className="text-xs">
      {store.isShared ? "Toko bersama juri" : "Toko contohmu"} <span className="wrap-anywhere">{store.slug}</span>
      {store.expiresAt && <>, berlaku sampai {formatWib(store.expiresAt)}</>}
    </p>
  );
  return (
    <div id="konsol" className="grow wrap-break-word [--dasar-lekat:calc(70px+env(safe-area-inset-bottom))] lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:[--dasar-lekat:0rem]">
      <a href="#isi" className="sr-only z-30 rounded-m bg-tinta font-semibold text-kertas focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:px-4 focus:py-3">
        Langsung ke isi halaman
      </a>
      <aside aria-label="Menu dan toko" className="panel-gulung sticky top-0 flex h-dvh flex-col gap-2 pt-3 pb-5 max-lg:hidden">
        <div className="pl-6">
          <Logo />
        </div>
        <SideNav waiting={waiting} hidden={hidden} />
        <div className="mt-auto flex items-start gap-3 pt-4 pr-3 pl-6">
          <Avatar name={store.ownerName} />
          <div className="min-w-0">
            <p className="text-sm font-bold">{store.ownerName}, pemilik</p>
            {validity}
          </div>
        </div>
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Menempel di atas, jadi dari layar mana pun agen bisa dihentikan dan sambungan yang putus ketahuan. */}
        <div className="sticky top-0 z-20">
          <TopBar storeName={store.name} customerId={store.customerId} agent={agent}>
            <MoreMenu ownerName={store.ownerName} hidden={hidden}>
              <div className="mt-2 border-t-[1.5px] border-garis px-3 pt-3 pb-1 text-tinta-2">{validity}</div>
            </MoreMenu>
          </TopBar>
          <LiveUpdates mark={mark} />
        </div>
        {agent.isPaused && (
          <p aria-hidden className={`px-5 py-2.5 text-sm font-semibold text-kertas lg:px-9 ${agent.blownBecause ? "bg-tolak" : "bg-tinta"}`}>
            {pausedNote(agent)}
          </p>
        )}
        {children}
        {/* Selalu ada di halaman, supaya pembaca layar membacakan yang baru masuk. */}
        <p role="status" className="sr-only">
          {[agent.isPaused ? pausedNote(agent) : "", ...pending.map(askingSentence), ...needsYou.map(needingSentence)].join(" ").trim()}
        </p>
        <BottomNav waiting={waiting} />
      </div>
    </div>
  );
}

const needingSentence = ({ customerName, awaitsReply }: Shell["needsYou"][number]) =>
  awaitsReply ? `${customerName} menunggu balasanmu.` : `Percakapan ${customerName} belum selesai.`;
