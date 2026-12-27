"use client";

import type { Shell } from "@/agent/console/shell";
import { StoreEmblem } from "@/ui/art/scenes";
import { Problem } from "@/ui/problem";
import { AgentBadge, PauseButton } from "@/ui/stage/agent-switch";
import { useAction } from "@/ui/use-action";
import { ConsoleLink } from "./link";
import { useOwnerAct } from "./use-owner-act";

type Props = { storeName: string; customerId: string; agent: Shell["agent"]; children: React.ReactNode };

// Nama toko, status agen yang sekaligus jalan ke Batas Kuasa, dan tombol Jeda.
export function TopBar({ storeName, customerId, agent, children }: Props) {
  const act = useOwnerAct(customerId);
  const pausing = useAction();
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-meja px-4 py-2 sm:px-5 lg:px-9">
      <StoreEmblem className="size-11 shrink-0 max-[23.5rem]:hidden" />
      <div className="flex min-w-0 flex-1 basis-24 flex-col items-start gap-0.5 lg:flex-row lg:items-center lg:gap-4">
        <p className="max-w-full truncate font-extrabold tracking-[-0.02em] lg:text-lg">{storeName}</p>
        <ConsoleLink href="/batas-kuasa" title="Atur Batas Kuasa" className="-my-2 inline-flex min-h-11 items-center">
          <AgentBadge {...agent} /> <span className="sr-only">Atur Batas Kuasa</span>
        </ConsoleLink>
      </div>
      <PauseButton agent={agent} act={act} pausing={pausing} />
      {children}
      <div className="basis-full empty:hidden">
        <Problem text={pausing.problem} />
      </div>
    </header>
  );
}
