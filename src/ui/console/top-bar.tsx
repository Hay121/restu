"use client";

import type { Shell } from "@/agent/console/shell";
import { AgentBadge, PauseButton } from "@/ui/stage/agent-switch";
import { useOwnerAct } from "./use-owner-act";

type Props = { storeName: string; customerId: string; agent: Shell["agent"]; children: React.ReactNode };

// Nama toko, status agen, dan tombol Jeda. Selalu menempel di atas, jadi agen bisa dihentikan dari layar mana pun.
export function TopBar({ storeName, customerId, agent, children }: Props) {
  const act = useOwnerAct(customerId);
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-garis bg-kertas px-5 py-2 lg:px-8">
      <div className="flex min-w-0 flex-1 basis-32 flex-col items-start lg:flex-row lg:items-center lg:gap-4">
        <p className="max-w-full truncate font-semibold lg:text-lg">{storeName}</p>
        <AgentBadge {...agent} />
      </div>
      <PauseButton agent={agent} act={act} />
      {children}
    </header>
  );
}
